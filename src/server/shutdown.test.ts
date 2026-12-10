import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter, once } from 'node:events';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { connectHttpTransport, connectSSETransport } from './transport.js';
import { handleShutdownSignals } from './shutdown.js';

const INBOUND_TOKEN = 'inbound-secret';

const freePort = async (): Promise<number> => {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
};

const headers = (port: number) => ({
  host: `localhost:${port}`,
  authorization: `Bearer ${INBOUND_TOKEN}`,
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
  'x-argocd-api-token': 'fake-token'
});

// Open a long-lived stream and resolve once its headers arrive. `ended` settles
// when the server finishes the response or the socket goes away.
const openStream = (
  port: number,
  path: string,
  extraHeaders: Record<string, string> = {}
): Promise<{ status: number; ended: Promise<void> }> =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'GET',
        headers: { ...headers(port), accept: 'text/event-stream', ...extraHeaders }
      },
      (res) => {
        const ended = new Promise<void>((done) => {
          res.on('end', done);
          res.on('close', done);
          res.on('error', () => done());
        });
        res.resume();
        resolve({ status: res.statusCode ?? 0, ended });
      }
    );
    req.on('error', reject);
    req.end();
  });

const initialize = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'shutdown-test', version: '1.0.0' }
  }
});

const initializeSession = (port: number): Promise<string> =>
  new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: headers(port) },
      (res) => {
        res.resume();
        res.on('end', () => {
          const sessionId = res.headers['mcp-session-id'];
          if (res.statusCode === 200 && typeof sessionId === 'string') resolve(sessionId);
          else reject(new Error(`initialize failed with ${res.statusCode}`));
        });
      }
    );
    req.on('error', reject);
    req.end(initialize);
  });

const portIsFree = async (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });

test('shutdown closes an open SSE session and releases the port', async () => {
  const port = await freePort();
  const server = connectSSETransport({ port, authToken: INBOUND_TOKEN });
  await once(server, 'listening');

  const stream = await openStream(port, '/sse');
  assert.equal(stream.status, 200);

  const started = Date.now();
  await server.shutdown();
  await stream.ended;
  // Well under the grace period: the session was closed, not timed out.
  assert.ok(Date.now() - started < 2_000, 'shutdown waited for the grace period');
  assert.equal(server.listening, false);
  assert.ok(await portIsFree(port));
});

test('shutdown closes an open Streamable HTTP session stream', async () => {
  const port = await freePort();
  const server = connectHttpTransport({ port, authToken: INBOUND_TOKEN });
  await once(server, 'listening');

  const sessionId = await initializeSession(port);
  const stream = await openStream(port, '/mcp', { 'mcp-session-id': sessionId });
  assert.equal(stream.status, 200);

  const started = Date.now();
  await server.shutdown();
  await stream.ended;
  assert.ok(Date.now() - started < 2_000, 'shutdown waited for the grace period');
  assert.equal(server.listening, false);
  assert.ok(await portIsFree(port));
});

test('shutdown of a listener that is already stopped resolves', async () => {
  const port = await freePort();
  const server = connectHttpTransport({ port, authToken: INBOUND_TOKEN, stateless: true });
  await once(server, 'listening');
  await server.shutdown();
  await server.shutdown();
});

const signalHarness = () => {
  const target = new EventEmitter();
  const codes: number[] = [];
  let onExit: (code: number) => void = () => {};
  const exited = new Promise<number>((resolve) => (onExit = resolve));
  const exit = (code: number) => {
    codes.push(code);
    onExit(code);
  };
  return { target: target as unknown as NodeJS.Process, emitter: target, codes, exit, exited };
};

test('SIGTERM runs the shutdown and exits with 0', async () => {
  const h = signalHarness();
  let calls = 0;
  const remove = handleShutdownSignals(
    async () => {
      calls++;
    },
    { target: h.target, exit: h.exit }
  );
  try {
    h.emitter.emit('SIGTERM', 'SIGTERM');
    assert.equal(await h.exited, 0);
    assert.equal(calls, 1);
  } finally {
    remove();
  }
});

test('a failed shutdown exits with 1', async () => {
  const h = signalHarness();
  const remove = handleShutdownSignals(
    async () => {
      throw new Error('boom');
    },
    { target: h.target, exit: h.exit }
  );
  try {
    h.emitter.emit('SIGINT', 'SIGINT');
    assert.equal(await h.exited, 1);
  } finally {
    remove();
  }
});

test('a shutdown that outlives the timeout exits with 1', async () => {
  const h = signalHarness();
  const remove = handleShutdownSignals(() => new Promise<void>(() => {}), {
    target: h.target,
    exit: h.exit,
    timeoutMs: 20
  });
  // The shutdown timer is unref'd so it never holds a real process open; keep this
  // test's event loop alive while it fires.
  const keepAlive = setInterval(() => {}, 1_000);
  try {
    h.emitter.emit('SIGTERM', 'SIGTERM');
    assert.equal(await h.exited, 1);
  } finally {
    clearInterval(keepAlive);
    remove();
  }
});

test('a second signal during shutdown exits at once with 1, and only once', async () => {
  const h = signalHarness();
  let finish: () => void = () => {};
  const remove = handleShutdownSignals(() => new Promise<void>((resolve) => (finish = resolve)), {
    target: h.target,
    exit: h.exit
  });
  try {
    h.emitter.emit('SIGTERM', 'SIGTERM');
    h.emitter.emit('SIGTERM', 'SIGTERM');
    assert.equal(await h.exited, 1);
    finish();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(h.codes, [1]);
  } finally {
    remove();
  }
});

// The real process, as a container runs it: SIGTERM with a client stream open must
// end in a prompt exit with status 0, not a hang until SIGKILL.
test('the server process exits cleanly on SIGTERM with a session open', async () => {
  const port = await freePort();
  const entry = fileURLToPath(new URL('../index.ts', import.meta.url));
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', entry, 'http', '--port', String(port)],
    {
      env: { ...process.env, MCP_AUTH_TOKEN: INBOUND_TOKEN, ARGOCD_TOKEN_REGISTRY_PATH: '' },
      stdio: ['ignore', 'ignore', 'pipe']
    }
  );
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const exited = once(child, 'exit') as Promise<[number | null, NodeJS.Signals | null]>;

  try {
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (stderr.includes('listening on')) resolve();
        else if (child.exitCode !== null) reject(new Error(`server exited early: ${stderr}`));
        else setTimeout(check, 50);
      };
      check();
    });

    const sessionId = await initializeSession(port);
    const stream = await openStream(port, '/mcp', { 'mcp-session-id': sessionId });
    assert.equal(stream.status, 200);

    const started = Date.now();
    child.kill('SIGTERM');
    const [code, signal] = await exited;
    await stream.ended;
    assert.equal(signal, null);
    assert.equal(code, 0, stderr);
    assert.ok(Date.now() - started < 3_000, 'exit took too long');
    assert.match(stderr, /Received SIGTERM/);
    assert.match(stderr, /Shutdown complete/);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
  }
});
