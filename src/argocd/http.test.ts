import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { HttpClient } from './http.js';
import { StaticTokenProvider, type TokenProvider } from './tokenProvider.js';

// These tests exercise the HttpClient's authentication behaviour against a
// fake `fetch`: which bearer token each request carries, and what happens when
// ArgoCD answers 401. No network is involved.

type Recorded = { url: string; authorization: string | undefined };

const BASE_URL = 'https://argocd.example.com';

// A provider whose token can be changed between calls and that records
// invalidations. Stands in for a command-backed provider without spawning
// processes: the HttpClient only depends on the TokenProvider interface. Like
// the real one, it only replaces its token when the rejected token is the one
// it currently holds.
class FakeProvider implements TokenProvider {
  public readonly description = 'fake provider';
  public invalidations = 0;
  public refreshes = 0;
  public tokens: string[] = [];
  constructor(
    private token: string,
    private readonly refreshable: boolean
  ) {}
  getToken(): Promise<string> {
    this.tokens.push(this.token);
    return Promise.resolve(this.token);
  }
  invalidate(rejectedToken: string): boolean {
    this.invalidations += 1;
    if (this.refreshable && rejectedToken === this.token) {
      this.refreshes += 1;
      this.token = `${this.token}-refreshed`;
    }
    return this.refreshable;
  }
}

let recorded: Recorded[];
let responses: Array<() => Response>;
// Every Response the fake fetch handed out, in order.
let returned: Response[];
const originalFetch = globalThis.fetch;

const jsonResponse =
  (status: number, body: unknown = {}) =>
  () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' }
    });

const streamResponse = (lines: string[]) => () =>
  new Response(lines.map((l) => `${l}\n`).join(''), { status: 200 });

beforeEach(() => {
  recorded = [];
  responses = [];
  returned = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    recorded.push({ url: String(input), authorization: headers.get('authorization') ?? undefined });
    const next = responses.shift();
    assert.ok(next, 'unexpected extra fetch call');
    const response = next();
    returned.push(response);
    return response;
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('requests carry the provider token as a bearer Authorization header', async () => {
  responses.push(jsonResponse(200, { ok: true }));
  const client = new HttpClient(BASE_URL, new StaticTokenProvider('static-token'));

  const { status, body } = await client.get<{ ok: boolean }>('/api/v1/applications');

  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true });
  assert.equal(recorded[0].authorization, 'Bearer static-token');
});

test('the token is resolved per request, not once at construction', async () => {
  // A command-backed provider yields a new token after its TTL; a long-lived
  // client must pick that up without being rebuilt.
  const provider = new FakeProvider('t1', true);
  const client = new HttpClient(BASE_URL, provider);
  responses.push(jsonResponse(200), jsonResponse(200));

  await client.get('/api/v1/applications');
  provider.invalidate('t1');
  await client.get('/api/v1/applications');

  assert.deepEqual(
    recorded.map((r) => r.authorization),
    ['Bearer t1', 'Bearer t1-refreshed']
  );
});

test('a 401 with a refreshable provider invalidates the token and retries once', async () => {
  const provider = new FakeProvider('stale', true);
  const client = new HttpClient(BASE_URL, provider);
  responses.push(jsonResponse(401, { error: 'invalid session' }), jsonResponse(200, { ok: true }));

  const { status } = await client.get('/api/v1/applications');

  assert.equal(status, 200);
  assert.equal(provider.invalidations, 1);
  assert.deepEqual(
    recorded.map((r) => r.authorization),
    ['Bearer stale', 'Bearer stale-refreshed']
  );
});

test('the rejected response is released before the request is retried', async () => {
  // Left unread, the 401 body would keep its connection busy during the retry.
  const provider = new FakeProvider('stale', true);
  const client = new HttpClient(BASE_URL, provider);
  responses.push(jsonResponse(401, { error: 'invalid session' }), jsonResponse(200, { ok: true }));

  await client.get('/api/v1/applications');

  assert.equal(returned[0].status, 401);
  assert.equal(returned[0].bodyUsed, true);
});

test('requests that shared a rejected token refresh it once between them', async () => {
  // Both requests go out with the stale token and both are answered 401. The
  // second 401 must not throw away the token the first one just refreshed.
  const provider = new FakeProvider('stale', true);
  const client = new HttpClient(BASE_URL, provider);
  responses.push(jsonResponse(401), jsonResponse(401), jsonResponse(200), jsonResponse(200));

  const results = await Promise.all([
    client.get('/api/v1/applications'),
    client.get('/api/v1/clusters')
  ]);

  assert.deepEqual(
    results.map((r) => r.status),
    [200, 200]
  );
  assert.equal(provider.refreshes, 1);
  assert.deepEqual(
    recorded.map((r) => r.authorization),
    ['Bearer stale', 'Bearer stale', 'Bearer stale-refreshed', 'Bearer stale-refreshed']
  );
});

test('a 401 with a static provider fails the request without retrying', async () => {
  const client = new HttpClient(BASE_URL, new StaticTokenProvider('static-token'));
  responses.push(jsonResponse(401, { error: 'invalid session' }));

  await assert.rejects(
    () => client.get('/api/v1/applications'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /401 Unauthorized/);
      assert.match(error.message, /static token/);
      assert.match(error.message, /invalid session/);
      assert.ok(!error.message.includes('static-token'), 'the token value is never quoted');
      return true;
    }
  );
  assert.equal(recorded.length, 1);
});

test('a second 401 after refreshing fails the request and is not retried again', async () => {
  const provider = new FakeProvider('stale', true);
  const client = new HttpClient(BASE_URL, provider);
  responses.push(jsonResponse(401), jsonResponse(401, { error: 'still invalid' }));

  await assert.rejects(
    () => client.get('/api/v1/applications'),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /401 Unauthorized/);
      assert.match(error.message, /after being refreshed/);
      assert.match(error.message, /still invalid/);
      return true;
    }
  );
  assert.equal(recorded.length, 2);
  assert.equal(provider.invalidations, 1);
});

test('mutating requests also refresh and retry on 401', async () => {
  const provider = new FakeProvider('stale', true);
  const client = new HttpClient(BASE_URL, provider);
  responses.push(jsonResponse(401), jsonResponse(200, { synced: true }));

  const { status } = await client.post('/api/v1/applications/app/sync', undefined, { prune: true });

  assert.equal(status, 200);
  assert.equal(recorded.length, 2);
});

test('streaming requests refresh and retry on 401 before any chunk is delivered', async () => {
  const provider = new FakeProvider('stale', true);
  const client = new HttpClient(BASE_URL, provider);
  responses.push(
    jsonResponse(401),
    streamResponse([JSON.stringify({ result: { content: 'line-1' } })])
  );
  const chunks: unknown[] = [];

  await client.getStream('/api/v1/applications/app/logs', undefined, (chunk) => chunks.push(chunk));

  assert.deepEqual(chunks, [{ content: 'line-1' }]);
  assert.deepEqual(
    recorded.map((r) => r.authorization),
    ['Bearer stale', 'Bearer stale-refreshed']
  );
});

test('a failing token provider rejects the request before anything is sent', async () => {
  const provider: TokenProvider = {
    description: 'broken helper',
    getToken: () => Promise.reject(new Error('command "helper" exited with code 1')),
    invalidate: () => true
  };
  const client = new HttpClient(BASE_URL, provider);

  await assert.rejects(() => client.get('/api/v1/applications'), /exited with code 1/);
  assert.equal(recorded.length, 0);
});
