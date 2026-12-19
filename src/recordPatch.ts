/** Compare persisted field values before a synchronization writes a new revision. */
export function hasPatchChanges(current: object, patch: object): boolean {
  const fields = current as Record<string, unknown>;
  return Object.entries(patch).some(([key, value]) => JSON.stringify(fields[key]) !== JSON.stringify(value));
}
