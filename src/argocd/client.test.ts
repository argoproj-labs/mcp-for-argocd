import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArgoCDClient } from './client.js';

const app = (name: string, health?: string, sync?: string) => ({
  metadata: { name, namespace: 'argocd' },
  spec: { project: 'default' },
  status: {
    ...(health ? { health: { status: health } } : {}),
    ...(sync ? { sync: { status: sync } } : {})
  }
});

const APPS = [
  app('a', 'Healthy', 'Synced'),
  app('b', 'Degraded', 'Synced'),
  app('c', 'Degraded', 'OutOfSync'),
  app('d', 'Progressing', 'OutOfSync'),
  app('e', 'Degraded', 'Synced'),
  app('f')
];

const listApplications = async (
  t: import('node:test').TestContext,
  params?: Parameters<ArgoCDClient['listApplications']>[0]
) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(JSON.stringify({ items: APPS, metadata: { resourceVersion: '1' } }))
  );
  const client = new ArgoCDClient('https://argocd.example.com', 'token');
  const result = await client.listApplications(params);
  return {
    names: result.items.map((item) => item.metadata.name),
    metadata: result.metadata
  };
};

test('listApplications without a status filter returns every application', async (t) => {
  const { names, metadata } = await listApplications(t);
  assert.deepEqual(names, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.equal(metadata.totalItems, 6);
  assert.equal(metadata.hasMore, false);
});

test('listApplications filters on health status', async (t) => {
  const { names, metadata } = await listApplications(t, { healthStatus: ['Degraded'] });
  assert.deepEqual(names, ['b', 'c', 'e']);
  assert.equal(metadata.totalItems, 3);
});

test('listApplications accepts several health statuses', async (t) => {
  const { names } = await listApplications(t, { healthStatus: ['Degraded', 'Progressing'] });
  assert.deepEqual(names, ['b', 'c', 'd', 'e']);
});

test('listApplications filters on sync status', async (t) => {
  const { names } = await listApplications(t, { syncStatus: ['OutOfSync'] });
  assert.deepEqual(names, ['c', 'd']);
});

test('listApplications requires an application to match both status filters', async (t) => {
  const { names } = await listApplications(t, {
    healthStatus: ['Degraded'],
    syncStatus: ['OutOfSync']
  });
  assert.deepEqual(names, ['c']);
});

test('listApplications counts an application with no status as Unknown', async (t) => {
  const { names } = await listApplications(t, {
    healthStatus: ['Unknown'],
    syncStatus: ['Unknown']
  });
  assert.deepEqual(names, ['f']);
});

test('listApplications paginates the filtered set, not the full list', async (t) => {
  const first = await listApplications(t, { healthStatus: ['Degraded'], limit: 2 });
  assert.deepEqual(first.names, ['b', 'c']);
  assert.equal(first.metadata.totalItems, 3);
  assert.equal(first.metadata.returnedItems, 2);
  assert.equal(first.metadata.hasMore, true);

  const second = await listApplications(t, { healthStatus: ['Degraded'], limit: 2, offset: 2 });
  assert.deepEqual(second.names, ['e']);
  assert.equal(second.metadata.hasMore, false);
});

test('listApplications treats an empty filter as no filter', async (t) => {
  const { names } = await listApplications(t, { healthStatus: [], syncStatus: [] });
  assert.equal(names.length, 6);
});
