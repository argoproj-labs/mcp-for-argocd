import type { V1alpha1ResourceDiff } from '../types/argocd-types.js';

const MAX_RESOURCES = 50;
const MAX_BYTES = 64 * 1024;

type ResourceDiff = Pick<V1alpha1ResourceDiff, 'group' | 'kind' | 'namespace' | 'name'> & {
  status: 'modified' | 'missing-live' | 'live-only';
  normalizedLiveState?: Record<string, unknown> | null;
  predictedLiveState?: Record<string, unknown> | null;
  redacted?: boolean;
  comparisonUnavailable?: boolean;
  statesOmitted?: boolean;
};

function parseState(state?: string): Record<string, unknown> | undefined {
  if (!state) return undefined;
  try {
    const value = JSON.parse(state);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // A missing or malformed comparison must leave the resource visible.
  }
  return undefined;
}

// Argo CD's managed-resources endpoint matches group, kind, namespace and name only.
function matchesVersion(item: V1alpha1ResourceDiff, version: string) {
  const apiVersion =
    parseState(item.targetState)?.apiVersion ?? parseState(item.liveState)?.apiVersion;
  return (
    typeof apiVersion === 'string' &&
    (apiVersion === version || apiVersion.split('/').pop() === version)
  );
}

function resourceDiff(item: V1alpha1ResourceDiff): ResourceDiff {
  const { group, kind, namespace, name } = item;
  const missingLive = item.liveState === 'null';
  const liveOnly = item.targetState === 'null';
  const status = missingLive ? 'missing-live' : liveOnly ? 'live-only' : 'modified';
  const resource: ResourceDiff = { group, kind, namespace, name, status };
  if (kind === 'Secret') return { ...resource, redacted: true };

  const normalizedLiveState = missingLive ? null : parseState(item.normalizedLiveState);
  const predictedLiveState = liveOnly ? null : parseState(item.predictedLiveState);
  if (normalizedLiveState?.kind === 'Secret' || predictedLiveState?.kind === 'Secret') {
    return { ...resource, redacted: true };
  }
  if (normalizedLiveState === undefined || predictedLiveState === undefined) {
    return { ...resource, comparisonUnavailable: true };
  }
  return { ...resource, normalizedLiveState, predictedLiveState };
}

export function getApplicationDiff(items: V1alpha1ResourceDiff[], version?: string) {
  const changed = items.filter(
    (item) =>
      (item.modified || item.liveState === 'null' || item.targetState === 'null') &&
      (!version || matchesVersion(item, version))
  );
  const resources: ResourceDiff[] = [];
  const result = { totalChanged: changed.length, truncated: false, resources };
  let remaining = MAX_BYTES - Buffer.byteLength(JSON.stringify(result));

  for (const item of changed.slice(0, MAX_RESOURCES)) {
    const entry = resourceDiff(item);
    const separator = resources.length ? 1 : 0;
    let size = Buffer.byteLength(JSON.stringify(entry)) + separator;
    if (size > remaining) {
      result.truncated = true;
      const { group, kind, namespace, name, status } = entry;
      const summary = { group, kind, namespace, name, status, statesOmitted: true };
      size = Buffer.byteLength(JSON.stringify(summary)) + separator;
      if (size > remaining) break;
      resources.push(summary);
    } else {
      resources.push(entry);
    }
    remaining -= size;
  }
  result.truncated ||= resources.length < changed.length;
  return result;
}
