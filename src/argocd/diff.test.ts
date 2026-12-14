import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderDiff } from './diff.js';

test('diff paths distinguish null, missing keys and positional array changes', () => {
  const result = renderDiff([
    {
      modified: true,
      normalizedLiveState: '{"a/b":[null,1],"gone":false,"same":{"x":1,"y":2}}',
      predictedLiveState: '{"a/b":[true,1,null],"same":{"y":2,"x":1},"~key":0}'
    }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(result.resources[0])).changes, [
    { path: '/a~1b/0', op: 'replace', before: null, after: true },
    { path: '/a~1b/2', op: 'add', after: null },
    { path: '/gone', op: 'remove', before: false },
    { path: '/~0key', op: 'add', after: 0 }
  ]);
});

test('reports truncation and unavailable comparisons explicitly', () => {
  const item = {
    modified: true,
    normalizedLiveState: '[]',
    predictedLiveState: JSON.stringify(Array(101).fill(1))
  };
  const result = renderDiff(Array(51).fill(item));
  assert.equal(result.totalChanged, 51);
  assert.equal(result.truncated, true);
  assert.equal(result.resources.length, 50);
  assert.ok('changes' in result.resources[0] && 'truncated' in result.resources[0]);
  assert.equal(result.resources[0].changes?.length, 100);
  assert.equal(result.resources[0].truncated, true);
  assert.equal(renderDiff([{ modified: true }]).resources[0].status, 'comparison-unavailable');
});
