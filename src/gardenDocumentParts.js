// Garden document partitioning keeps stable per-entry identities and legacy documents readable.
// This is a storage representation inside the existing Garden authority, not another database.
export const gardenDocumentKeys = new Set(['hearthland.garden.records.v1', 'hearthland.garden.growing-areas.v2']);
const marker = '_gardenDocumentParts';
const part = '_gardenDocumentPart';
export function splitGardenDocument(key, value, force = false) {
  if (!gardenDocumentKeys.has(key) || (!force && new TextEncoder().encode(JSON.stringify(value)).length < 262144)) return [value];
  const root = { ...value }; delete root[marker]; delete root[part];
  const arrays = Object.keys(root).filter(name => Array.isArray(root[name]));
  const fragments = [], counts = {};
  for (const name of arrays) {
    counts[name] = root[name].length;
    const seen = new Set();
    root[name].forEach((entry, position) => {
      if (!entry || typeof entry.id !== 'string' || seen.has(entry.id)) throw new Error('Garden history needs unique stable entry IDs before saving.');
      seen.add(entry.id);
      fragments.push({ id: `garden-part:${name}:${entry.id}`, schemaVersion: value.schemaVersion,
        [part]: { name, position }, [name]: [entry] });
    });
    root[name] = [];
  }
  root[marker] = { version: 1, arrays, counts };
  return [root, ...fragments];
}
export function joinGardenDocument(values) {
  const roots = values.filter(value => !value[part]);
  if (roots.length > 1) throw new Error("Garden document has multiple headers. Reload before changing records.");
  const root = roots[0];
  if (!root) { if (values.length) throw new Error('Garden document header is missing. Reload before changing records.'); return null; }
  if (!root[marker]) return root;
  if (root[marker].version !== 1) throw new Error('This Garden storage format needs a newer application.');
  const result = { ...root };
  delete result[marker];
  for (const name of root[marker].arrays) {
    result[name] = values.filter(value => value[part]?.name === name)
      .sort((a, b) => a[part].position - b[part].position).flatMap(value => value[name]);
    if (root[marker].counts && result[name].length !== root[marker].counts[name]) throw new Error("Garden history is incomplete. Reload before changing records.");
    const ids = new Set();
    for (const entry of result[name]) { if (!entry || typeof entry.id !== 'string' || ids.has(entry.id)) throw new Error('Garden history contains conflicting entries. Reload before changing records.'); ids.add(entry.id); }
  }
  return result;
}
export function isPartitionedGardenDocument(values) { return values.some(value => value[marker]); }
