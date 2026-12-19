// Provenance for untouched, generated setup documents; never mark user input.
const key = "hearthland.bootstrap-defaults.cache.v1";
type Store = Pick<Storage, "getItem" | "setItem">;
function read(storage: Pick<Storage, "getItem">): Record<string, string> {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, string> : {};
  } catch { return {}; }
}
export function rememberBootstrapDefault(storage: Store, source: string) {
  const value = storage.getItem(source);
  if (value !== null) storage.setItem(key, JSON.stringify({ ...read(storage), [source]: value }));
}
export function isUntouchedBootstrapDefault(storage: Pick<Storage, "getItem">, source: string) {
  const value = storage.getItem(source);
  return value !== null && read(storage)[source] === value;
}
