import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from './server.js';
import { TokenRegistry } from './tokenRegistry.js';
import type { HttpClient } from '../argocd/http.js';

// These tests exercise the per-call token-resolution boundary in resolveClient
// via the registered tool handlers. The security-critical invariant is:
//
//   the default (session) token is bound to the default base URL ONLY and must
//   never be sent to a caller-supplied base URL.
//
// resolveClient is private, so we drive a real tool handler. When no token can
// be resolved for the requested base URL, the handler returns an error result
// *before* making any HTTP request, so these tests are hermetic (no network).

const DEFAULT_BASE_URL = 'https://argocd.internal.example.com';
const DEFAULT_TOKEN = 'default-secret-token';
const EVIL_BASE_URL = 'https://evil.example.com';
// A legitimately registered second instance (distinct from the default), used to
// prove that the presence of an unrelated registry entry doesn't change how the
// default base URL resolves its token.
const OTHER_BASE_URL = 'https://argocd.other.example.com';

// Invoke a registered tool's handler with the given arguments and return the
// raw CallTool result ({ isError, content: [{ text }] }).
const callTool = async (
  server: ReturnType<typeof createServer>,
  toolName: string,
  args: Record<string, unknown>
): Promise<{ isError?: boolean; content: { text: string }[] }> => {
  // The MCP SDK stores registered tools (with their handlers) on _registeredTools.
  const registered = (
    server as unknown as {
      _registeredTools: Record<string, { handler: (...a: unknown[]) => Promise<unknown> }>;
    }
  )._registeredTools;
  const tool = registered[toolName];
  assert.ok(tool, `tool "${toolName}" is registered`);
  // The SDK exposes the tool's registered callback as `handler`.
  assert.equal(typeof tool.handler, 'function', `tool "${toolName}" has a handler`);
  return (await tool.handler(args, {})) as { isError?: boolean; content: { text: string }[] };
};

const textOf = (result: { content: { text: string }[] }): string =>
  result.content.map((c) => c.text).join('\n');

// Resolve the client the server would use for a base URL and return the token
// its provider yields, without sending any request.
const resolveClient = (server: ReturnType<typeof createServer>, argocdBaseUrl: string) =>
  (
    server as unknown as {
      resolveClient: (a: { argocdBaseUrl?: string }) => { client: HttpClient };
    }
  ).resolveClient({ argocdBaseUrl });

const resolvedToken = (
  server: ReturnType<typeof createServer>,
  argocdBaseUrl: string
): Promise<string> => resolveClient(server, argocdBaseUrl).client.tokenProvider.getToken();

test('overridden base URL with no registry entry does NOT receive the default token', async () => {
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: new TokenRegistry()
  });

  const result = await callTool(server, 'list_applications', { argocdBaseUrl: EVIL_BASE_URL });

  // The call must fail to resolve a token (so nothing is ever sent to the
  // attacker host) rather than silently pairing the default token with it.
  assert.equal(result.isError, true);
  assert.match(textOf(result), /Missing required ArgoCD API token/);
  assert.match(textOf(result), new RegExp(EVIL_BASE_URL));
});

test('overridden base URL with a registry entry uses the registry token, not the default', async () => {
  const registry = new TokenRegistry([{ baseUrl: EVIL_BASE_URL, token: 'registered-token' }]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  // resolveClient should succeed and pair EVIL_BASE_URL with 'registered-token'
  // (not DEFAULT_TOKEN). We assert on the cached client built for this base URL.
  const token = await resolvedToken(server, EVIL_BASE_URL);

  assert.equal(token, 'registered-token');
  assert.notEqual(token, DEFAULT_TOKEN);
});

test('default base URL uses the default token', async () => {
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: new TokenRegistry()
  });

  assert.equal(await resolvedToken(server, DEFAULT_BASE_URL), DEFAULT_TOKEN);
});

test('default base URL match is normalized (trailing slash / case)', async () => {
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: new TokenRegistry()
  });

  // Same host, different formatting — must still be treated as the default URL
  // and receive the default token.
  assert.equal(await resolvedToken(server, `${DEFAULT_BASE_URL.toUpperCase()}/`), DEFAULT_TOKEN);
});

test('overriding argocdBaseUrl to the default instance reuses the session token (registry present)', async () => {
  // The README invariant: overriding argocdBaseUrl to the DEFAULT instance
  // (same host, formatting aside) reuses the session token, while pointing it at
  // any OTHER instance requires a registry entry. Here a registry exists with an
  // entry for a *different* registered host; overriding to the default host
  // (differently formatted) must still resolve the default session token, not
  // fail or consult the registry.
  const registry = new TokenRegistry([{ baseUrl: OTHER_BASE_URL, token: 'registered-token' }]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  assert.equal(await resolvedToken(server, `${DEFAULT_BASE_URL.toUpperCase()}/`), DEFAULT_TOKEN);
});

test('overriding argocdBaseUrl to a different instance with no registry entry sends no request', async () => {
  // The README invariant's failure mode: pointing argocdBaseUrl at an instance
  // that is NOT in the registry must fail with "Missing required ArgoCD API
  // token" before any HTTP request is made — even though a valid default token
  // exists for the default host, it must never be sent to the other host.
  const registry = new TokenRegistry([{ baseUrl: DEFAULT_BASE_URL, token: 'registered-default' }]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  const result = await callTool(server, 'list_applications', { argocdBaseUrl: EVIL_BASE_URL });

  assert.equal(result.isError, true);
  assert.match(textOf(result), /Missing required ArgoCD API token/);
  assert.match(textOf(result), new RegExp(EVIL_BASE_URL));
});

test('with no default token, an overridden URL still resolves only from the registry', async () => {
  // Tokenless session (allowed when a registry is configured). The default token
  // is empty, so even the default URL has no token, and an unregistered override
  // must fail rather than borrow anything.
  const registry = new TokenRegistry([{ baseUrl: DEFAULT_BASE_URL, token: 'registered-default' }]);
  const server = createServer({
    argocdBaseUrl: '',
    argocdApiToken: '',
    tokenRegistry: registry
  });

  const result = await callTool(server, 'list_applications', { argocdBaseUrl: EVIL_BASE_URL });
  assert.equal(result.isError, true);
  assert.match(textOf(result), /Missing required ArgoCD API token/);
});

// --- Command-backed registry entries -------------------------------------

const commandPrinting = (token: string): string[] => [
  process.execPath,
  '-e',
  `process.stdout.write(${JSON.stringify(token)})`
];

test('a registry entry with tokenCommand resolves its token by running the command', async () => {
  const registry = new TokenRegistry([
    { baseUrl: OTHER_BASE_URL, tokenCommand: commandPrinting('command-token') }
  ]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  assert.equal(await resolvedToken(server, OTHER_BASE_URL), 'command-token');
});

test('the default base URL falls back to a tokenCommand registry entry in a tokenless session', async () => {
  const registry = new TokenRegistry([
    { baseUrl: DEFAULT_BASE_URL, tokenCommand: commandPrinting('command-token') }
  ]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: '',
    tokenRegistry: registry
  });

  assert.equal(await resolvedToken(server, DEFAULT_BASE_URL), 'command-token');
});

test('repeated calls for the same base URL reuse one client (and so one token cache)', () => {
  // The provider owns the cache; if the server rebuilt the client per call the
  // command would be re-run for every tool call.
  const registry = new TokenRegistry([
    { baseUrl: OTHER_BASE_URL, tokenCommand: commandPrinting('command-token') }
  ]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  assert.equal(
    resolveClient(server, OTHER_BASE_URL),
    resolveClient(server, `${OTHER_BASE_URL.toUpperCase()}/`)
  );
});

test('a failing tokenCommand surfaces as a tool error naming the command, not a crash', async () => {
  const registry = new TokenRegistry([
    {
      baseUrl: OTHER_BASE_URL,
      tokenCommand: [
        process.execPath,
        '-e',
        `process.stderr.write('password=hunter2'); process.exit(2)`
      ]
    }
  ]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  const result = await callTool(server, 'list_applications', { argocdBaseUrl: OTHER_BASE_URL });

  assert.equal(result.isError, true);
  assert.match(textOf(result), /exited with code 2/);
  // The tool result goes to the caller (and into model context): the command's
  // stderr stays in the server log.
  assert.ok(!textOf(result).includes('hunter2'));
});

// --- Tool calls against a fake ArgoCD ------------------------------------

// Run `fn` with global fetch replaced by `fake`, counting the calls it gets.
const withFetch = async <T>(
  fake: (url: string, init?: RequestInit) => Response,
  fn: (calls: () => number) => Promise<T>
): Promise<T> => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    // Constructing the Request applies fetch's own validation of the URL and
    // headers, so an input the real fetch would refuse is refused here too.
    new Request(input, init);
    return fake(String(input), init);
  }) as typeof fetch;
  try {
    return await fn(() => calls);
  } finally {
    globalThis.fetch = original;
  }
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('a tokenCommand that prints more than a token fails the call without echoing its output', async () => {
  // Sent as a header, this output is refused by fetch with an error that quotes
  // the whole value. It must be stopped before it gets that far.
  const registry = new TokenRegistry([
    {
      baseUrl: OTHER_BASE_URL,
      tokenCommand: commandPrinting('Refreshing session...\nleaked-secret\n')
    }
  ]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  await withFetch(
    () => json(200, { items: [] }),
    async (calls) => {
      const result = await callTool(server, 'list_applications', { argocdBaseUrl: OTHER_BASE_URL });

      assert.equal(result.isError, true);
      assert.match(textOf(result), /not a single token/);
      assert.ok(!textOf(result).includes('leaked-secret'));
      assert.equal(calls(), 0, 'nothing is sent');
    }
  );
});

test('a tool call fails with the auth error when ArgoCD still answers 401 after a refresh', async () => {
  // list_applications only reads the response body, so a 401 passed through
  // as a response would come back as a successful, empty list.
  const registry = new TokenRegistry([
    { baseUrl: OTHER_BASE_URL, tokenCommand: commandPrinting('command-token') }
  ]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });

  await withFetch(
    () => json(401, { error: 'invalid session', code: 16 }),
    async (calls) => {
      const result = await callTool(server, 'list_applications', { argocdBaseUrl: OTHER_BASE_URL });

      assert.equal(result.isError, true);
      assert.match(textOf(result), /401 Unauthorized/);
      assert.match(textOf(result), /after being refreshed/);
      assert.ok(!textOf(result).includes('command-token'));
      assert.equal(calls(), 2, 'sent once, then once more with the refreshed token');
    }
  );
});

test('a tool call fails with the auth error when ArgoCD rejects a static token', async () => {
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: new TokenRegistry()
  });

  await withFetch(
    () => json(401, { error: 'invalid session', code: 16 }),
    async (calls) => {
      const result = await callTool(server, 'list_applications', {});

      assert.equal(result.isError, true);
      assert.match(textOf(result), /401 Unauthorized/);
      assert.ok(!textOf(result).includes(DEFAULT_TOKEN));
      assert.equal(calls(), 1);
    }
  );
});

test('a base URL with userinfo is rejected and does not break later calls to the same instance', async () => {
  // Userinfo is not part of the normalized base URL, so a client built from
  // such a URL would be cached under the clean URL's key and then be handed to
  // every later call for that instance, where fetch refuses it each time.
  const registry = new TokenRegistry([{ baseUrl: OTHER_BASE_URL, token: 'registered-token' }]);
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: registry
  });
  const withUserinfo = OTHER_BASE_URL.replace('https://', 'https://someuser:somepassword@');

  await withFetch(
    () => json(200, { items: [] }),
    async (calls) => {
      const rejected = await callTool(server, 'list_applications', { argocdBaseUrl: withUserinfo });

      assert.equal(rejected.isError, true);
      assert.match(textOf(rejected), /must not contain credentials/);
      assert.ok(!textOf(rejected).includes('somepassword'));
      assert.equal(calls(), 0, 'nothing is sent for the rejected URL');

      const accepted = await callTool(server, 'list_applications', {
        argocdBaseUrl: OTHER_BASE_URL
      });

      assert.equal(accepted.isError, false, textOf(accepted));
      assert.equal(calls(), 1);
    }
  );
});
