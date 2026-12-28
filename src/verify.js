export function compareEventIds(expectedIds, storedIds) {
  const expected = new Set(expectedIds), stored = new Set(storedIds);
  const missing = [...expected].filter(id => !stored.has(id));
  const unexpected = [...stored].filter(id => !expected.has(id));
  const duplicates = storedIds.length - stored.size;
  return {ok: missing.length===0 && unexpected.length===0, expected: expected.size,
    stored: stored.size, missing: missing.length, unexpected: unexpected.length,
    duplicates, missingSample: missing.slice(0,5), unexpectedSample: unexpected.slice(0,5)};
}
