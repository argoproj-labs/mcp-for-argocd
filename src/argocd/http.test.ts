import assert from 'node:assert';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { HttpClient } from './http.js';

describe('HttpClient timeout', () => {
  let server: Server | undefined;

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
    server = undefined;
  });

  async function listen(handler: Parameters<typeof createServer>[1]): Promise<string> {
    server = createServer(handler);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  }

  it('rejects a request when Argo CD never answers', async () => {
    const baseUrl = await listen(() => {});
    const client = new HttpClient(baseUrl, 'token', 100);
    await assert.rejects(client.get('/api/v1/applications'), { name: 'TimeoutError' });
  });

  it('rejects a log stream that stalls after the headers', async () => {
    const baseUrl = await listen((_req, res) => {
      res.writeHead(200);
      res.write('{"result":{"content":"a"}}\n');
    });
    const client = new HttpClient(baseUrl, 'token', 100);
    await assert.rejects(client.getStream('/api/v1/applications/a/logs'), {
      name: 'TimeoutError'
    });
  });

  it('still returns a prompt response', async () => {
    const baseUrl = await listen((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end('{"ok":true}');
    });
    const client = new HttpClient(baseUrl, 'token', 1000);
    const { body } = await client.get<{ ok: boolean }>('/api/v1/applications');
    assert.deepStrictEqual(body, { ok: true });
  });
});
