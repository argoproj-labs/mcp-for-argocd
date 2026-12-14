import type { V1alpha1ResourceDiff } from '../types/argocd-types.js';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Change = { path: string; op: 'add' | 'remove' | 'replace'; before?: Json; after?: Json };

const preview = (value: Json | undefined) =>
  typeof value === 'object' && value !== null
    ? undefined
    : typeof value === 'string' && value.length > 256
      ? value.slice(0, 256) + '…'
      : value;

function* changes(before: Json | undefined, after: Json | undefined, path = ''): Generator<Change> {
  if (before === after) return;
  if (
    before &&
    after &&
    typeof before === 'object' &&
    typeof after === 'object' &&
    Array.isArray(before) === Array.isArray(after)
  ) {
    const a = before as Record<string, Json>;
    const b = after as Record<string, Json>;
    const keys = Array.isArray(before)
      ? Array.from({ length: Math.max(before.length, (after as Json[]).length) }, (_, i) =>
          String(i)
        )
      : [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const key of keys) {
      const segment = key.replace(/~/g, '~0').replace(/\//g, '~1');
      yield* changes(
        Object.prototype.hasOwnProperty.call(a, key) ? a[key] : undefined,
        Object.prototype.hasOwnProperty.call(b, key) ? b[key] : undefined,
        path + '/' + segment
      );
    }
    return;
  }
  yield {
    path,
    op: before === undefined ? 'add' : after === undefined ? 'remove' : 'replace',
    before: preview(before),
    after: preview(after)
  };
}

function renderResource(item: V1alpha1ResourceDiff) {
  const { group, kind, namespace, name } = item;
  const resource = { group, kind, namespace, name };
  if (item.liveState === 'null') return { ...resource, status: 'missing-live' };
  if (item.targetState === 'null') return { ...resource, status: 'live-only' };
  if (kind === 'Secret') return { ...resource, status: 'modified', redacted: true };
  if (!item.normalizedLiveState || !item.predictedLiveState) {
    return { ...resource, status: 'comparison-unavailable' };
  }
  let before: Json, after: Json;
  try {
    before = JSON.parse(item.normalizedLiveState);
    after = JSON.parse(item.predictedLiveState);
  } catch {
    return { ...resource, status: 'comparison-unavailable' };
  }
  const fields: Change[] = [];
  for (const change of changes(before, after)) {
    if (fields.length === 100)
      return { ...resource, status: 'modified', changes: fields, truncated: true };
    fields.push(change);
  }
  return { ...resource, status: 'modified', changes: fields };
}

export function renderDiff(items: V1alpha1ResourceDiff[]) {
  const changed = items.filter(
    (item) => item.modified || item.liveState === 'null' || item.targetState === 'null'
  );
  return {
    totalChanged: changed.length,
    truncated: changed.length > 50,
    resources: changed.slice(0, 50).map(renderResource)
  };
}
