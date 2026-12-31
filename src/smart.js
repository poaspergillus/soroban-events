// Zero-config smart resume + plugin registry.
export async function smartResume(streamer, store, key = "default") {
  const latest = await streamer.getLatestLedger();
  let from = store ? await store.resumeFrom(key, latest) : latest;
  const health = await streamer.doctor({ checkpointLedger: from - 1 });
  if (health.gap) from = health.oldestLedger;
  return {
    fromLedger: from,
    latestLedger: latest,
    historicalGap: Boolean(health.gap),
    gapRecovered: false,
    requiresManualRecovery: Boolean(health.gap),
    health,
  };
}
const plugins = new Map();
export function registerPlugin(name, fn) {
  if (!name || typeof fn !== 'function') throw new TypeError('plugin name and function required');
  plugins.set(name, fn);
}
export function getPlugin(name) {
  return plugins.get(name);
}
export function listPlugins() {
  return [...plugins.keys()];
}
