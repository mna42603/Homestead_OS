export type DateOnly = string;

export function currentTimeZone() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); return zone; } catch { return "UTC"; }
}

export function isIanaTimeZone(value: string) {
  if (value !== "UTC" && !/^[A-Za-z_+-]+\/[A-Za-z_+\-/]+$/.test(value)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

export function dateOnlyFromLocalDate(value = new Date()): DateOnly {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` as DateOnly;
}

export function assertDateOnly(value: string): DateOnly {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid local date-only value.");
  const [year, month, day] = value.split("-").map(Number), instant = Date.UTC(year, month - 1, day), check = new Date(instant);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) throw new Error("Invalid local date-only value.");
  return value as DateOnly;
}

export function addDateOnly(value: string, days: number): DateOnly {
  const safe = assertDateOnly(value), [year, month, day] = safe.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}` as DateOnly;
}
