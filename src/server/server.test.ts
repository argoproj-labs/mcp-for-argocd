import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from './server.js';
import { TokenRegistry } from './tokenRegistry.js';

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
  const client = (
    server as unknown as {
      resolveClient: (a: { argocdBaseUrl?: string }) => unknown;
    }
  ).resolveClient({ argocdBaseUrl: EVIL_BASE_URL }) as { client: { apiToken: string } };

  assert.equal(client.client.apiToken, 'registered-token');
  assert.notEqual(client.client.apiToken, DEFAULT_TOKEN);
});

test('default base URL uses the default token', async () => {
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: new TokenRegistry()
  });

  const client = (
    server as unknown as {
      resolveClient: (a: { argocdBaseUrl?: string }) => unknown;
    }
  ).resolveClient({ argocdBaseUrl: DEFAULT_BASE_URL }) as { client: { apiToken: string } };

  assert.equal(client.client.apiToken, DEFAULT_TOKEN);
});

test('default base URL match is normalized (trailing slash / case)', async () => {
  const server = createServer({
    argocdBaseUrl: DEFAULT_BASE_URL,
    argocdApiToken: DEFAULT_TOKEN,
    tokenRegistry: new TokenRegistry()
  });

  // Same host, different formatting — must still be treated as the default URL
  // and receive the default token.
  const client = (
    server as unknown as {
      resolveClient: (a: { argocdBaseUrl?: string }) => unknown;
    }
  ).resolveClient({ argocdBaseUrl: `${DEFAULT_BASE_URL.toUpperCase()}/` }) as {
    client: { apiToken: string };
  };

  assert.equal(client.client.apiToken, DEFAULT_TOKEN);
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

  const client = (
    server as unknown as {
      resolveClient: (a: { argocdBaseUrl?: string }) => unknown;
    }
  ).resolveClient({ argocdBaseUrl: `${DEFAULT_BASE_URL.toUpperCase()}/` }) as {
    client: { apiToken: string };
  };

  assert.equal(client.client.apiToken, DEFAULT_TOKEN);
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

test('tools preserve non-JSON errors and fall back to HTTP status for empty or unreadable bodies', async (t) => {
  const server = createServer({ argocdBaseUrl: DEFAULT_BASE_URL, argocdApiToken: DEFAULT_TOKEN });
  const unreadable = new Response('unavailable', { status: 503 });
  await unreadable.text();
  const responses = [
    new Response('unauthorized', { status: 401 }),
    new Response('<html>Forbidden</html>', { status: 403 }),
    new Response(null, { status: 404 }),
    unreadable
  ];
  t.mock.method(globalThis, 'fetch', async () => responses.shift());
  for (const [status, text] of [
    [401, 'unauthorized'],
    [403, '<html>Forbidden</html>'],
    [404, 'Argo CD returned HTTP 404'],
    [503, 'Argo CD returned HTTP 503']
  ]) {
    const result = await callTool(server, 'get_application', { applicationName: 'test' });
    assert.deepEqual(result, {
      isError: true,
      _meta: { argocdHttpStatus: status },
      content: [{ type: 'text', text }]
    });
  }
});

test('regular and streaming tools return the complete Argo CD JSON error', async (t) => {
  const server = createServer({ argocdBaseUrl: DEFAULT_BASE_URL, argocdApiToken: DEFAULT_TOKEN });
  const body = JSON.stringify({
    error: 'permission denied',
    code: 7,
    message: 'permission denied',
    details: [{ reason: 'x'.repeat(70000), resource: 'test' }]
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { status: 403 }));
  for (const tool of ['get_application', 'get_application_workload_logs']) {
    const result = await callTool(server, tool, {
      applicationName: 'test',
      applicationNamespace: 'argocd',
      resourceRef: { kind: 'Pod', name: 'api', namespace: 'prod', group: '', version: 'v1' },
      container: 'api'
    });
    assert.deepEqual(result, {
      isError: true,
      _meta: { argocdHttpStatus: 403 },
      content: [{ type: 'text', text: body }]
    });
  }
});

const LIST_APPLICATIONS_RESPONSE = JSON.stringify({
  items: [
    {
      metadata: { name: 'api' },
      status: { health: { status: 'Healthy' }, sync: { status: 'Synced' } }
    },
    {
      metadata: { name: 'web' },
      status: { health: { status: 'Degraded' }, sync: { status: 'OutOfSync' } }
    },
    {
      metadata: { name: 'worker' },
      status: { health: { status: 'Degraded' }, sync: { status: 'Synced' } }
    }
  ]
});

test('list_applications passes health_status and sync_status to the filter', async (t) => {
  const server = createServer({ argocdBaseUrl: DEFAULT_BASE_URL, argocdApiToken: DEFAULT_TOKEN });
  const fetchMock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(LIST_APPLICATIONS_RESPONSE)
  );

  const degraded = JSON.parse(
    textOf(await callTool(server, 'list_applications', { health_status: ['Degraded'] }))
  );
  assert.deepEqual(
    degraded.items.map((item: { metadata: { name: string } }) => item.metadata.name),
    ['web', 'worker']
  );
  assert.equal(degraded.metadata.totalItems, 2);

  const both = JSON.parse(
    textOf(
      await callTool(server, 'list_applications', {
        health_status: ['Degraded'],
        sync_status: ['OutOfSync']
      })
    )
  );
  assert.deepEqual(
    both.items.map((item: { metadata: { name: string } }) => item.metadata.name),
    ['web']
  );

  // The status filters are applied by the server: they are never sent to Argo CD.
  for (const call of fetchMock.mock.calls) {
    const url = String(call.arguments[0]);
    assert.doesNotMatch(url, /health|sync/i);
  }
});

test('list_applications input schema accepts only Argo CD status values', () => {
  const server = createServer({ argocdBaseUrl: DEFAULT_BASE_URL, argocdApiToken: DEFAULT_TOKEN });
  const registered = (
    server as unknown as {
      _registeredTools: Record<
        string,
        { inputSchema: { safeParse: (value: unknown) => { success: boolean } } }
      >;
    }
  )._registeredTools;
  const schema = registered['list_applications'].inputSchema;
  assert.equal(schema.safeParse({ health_status: ['Degraded', 'Progressing'] }).success, true);
  assert.equal(schema.safeParse({ sync_status: ['OutOfSync'] }).success, true);
  assert.equal(schema.safeParse({}).success, true);
  assert.equal(schema.safeParse({ health_status: ['Broken'] }).success, false);
  assert.equal(schema.safeParse({ sync_status: ['Degraded'] }).success, false);
  assert.equal(schema.safeParse({ health_status: 'Degraded' }).success, false);
});
