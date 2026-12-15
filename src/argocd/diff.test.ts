import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getApplicationDiff } from './diff.js';

const item = {
  kind: 'Deployment',
  name: 'api',
  modified: true,
  normalizedLiveState: '{"containers":[{"name":"api"}]}',
  predictedLiveState: '{"containers":[{"name":"proxy"},{"name":"api"}]}'
};

test('preserves controller states and honors its modified flag', () => {
  const result = getApplicationDiff([item, { ...item, modified: false }]);
  assert.equal(result.totalChanged, 1);
  assert.deepEqual(result.resources[0].normalizedLiveState, { containers: [{ name: 'api' }] });
  assert.deepEqual(result.resources[0].predictedLiveState, {
    containers: [{ name: 'proxy' }, { name: 'api' }]
  });
});

test('keeps changed resources visible when the controller comparison is unavailable', () => {
  for (const predictedLiveState of [undefined, 'null', '{']) {
    const result = getApplicationDiff([{ ...item, predictedLiveState }]);
    assert.equal(result.resources[0].comparisonUnavailable, true);
    assert.equal(result.totalChanged, 1);
  }
});

test('limits the number of resources and reports the full count', () => {
  for (const count of [49, 50, 51]) {
    const result = getApplicationDiff(Array(count).fill(item));
    assert.equal(result.totalChanged, count);
    assert.equal(result.truncated, count > 50);
    assert.equal(result.resources.length, Math.min(count, 50));
  }
});

test('omits oversized state pairs and keeps the response within the UTF-8 byte budget', () => {
  const large = { ...item, predictedLiveState: JSON.stringify({ data: '界'.repeat(22000) }) };
  const result = getApplicationDiff([large, item]);
  assert.equal(result.truncated, true);
  assert.equal(result.totalChanged, 2);
  assert.ok('statesOmitted' in result.resources[0]);
  assert.ok(result.resources[1].predictedLiveState);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 65536);
});

test('desired manifests are opt-in and independent of comparison availability', () => {
  const desired = { apiVersion: 'apps/v1', kind: 'Deployment' };
  const resource = { ...item, targetState: JSON.stringify(desired), predictedLiveState: undefined };
  assert.equal(getApplicationDiff([resource]).resources[0].targetState, undefined);
  const options = { includeDesiredManifest: true, version: 'apps/v1' };
  const result = getApplicationDiff([resource, { ...resource, modified: false }], options);
  assert.equal(result.resources.length, 1);
  assert.deepEqual(result.resources[0].targetState, desired);
  assert.equal(result.resources[0].comparisonUnavailable, true);
  assert.equal(
    getApplicationDiff([item], { includeDesiredManifest: true }).resources[0].targetUnavailable,
    true
  );
});

test('live-only resources match the live version and Secrets stay redacted', () => {
  const live = { ...item, targetState: 'null', liveState: '{"apiVersion":"v1"}' };
  const secret = { kind: 'Secret', targetState: '{"apiVersion":"v1","data":{"key":"private"}}' };
  const result = getApplicationDiff([live, secret], {
    includeDesiredManifest: true,
    includeUnchanged: true,
    version: 'v1'
  });
  assert.equal(result.totalChanged, 1);
  assert.equal(result.resources[0].targetState, null);
  assert.equal(result.resources[1].redacted, true);
  assert.equal(result.resources[1].targetState, undefined);
  assert.doesNotMatch(JSON.stringify(result), /private/);
});
