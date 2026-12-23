import { LocalApiError } from "./localApi";

export const COMPATIBILITY_FALLBACK_KEY = "hearthland.data-platform.compatibility-fallback.v1";

export function isTransientBackendFailure(error: unknown): boolean {
  if (isLocalApiUnreachable(error)) return true;
  if (!error || typeof error !== "object") return false;
  if (error instanceof LocalApiError) {
    if (error.kind === "timeout" || error.kind === "invalid-response") return true;
    return typeof error.status === "number" && error.status >= 500;
  }
  return false;
}

export function isLocalApiUnreachable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if (error instanceof DOMException && (error.name === "AbortError" || error.name === "TimeoutError")) return false;
  if (error instanceof LocalApiError) {
    if (error.status != null) return false;
    if (error.kind === "timeout" || error.kind === "invalid-response" || error.kind === "http") return false;
    return error.kind === "unreachable" || error.status == null;
  }
  if (error instanceof TypeError) return true;
  const name = "name" in error ? String(error.name) : "";
  return name === "NetworkError";
}

export function shouldSkipFallbackReimport(storage: Pick<Storage, "getItem">): boolean {
  return storage.getItem(COMPATIBILITY_FALLBACK_KEY) === "1";
}

export function markCompatibilityFallback(storage: Pick<Storage, "setItem">) {
  storage.setItem(COMPATIBILITY_FALLBACK_KEY, "1");
}

export function clearCompatibilityFallback(storage: Pick<Storage, "setItem"> & Partial<Pick<Storage, "removeItem">>) {
  if (storage.removeItem) storage.removeItem(COMPATIBILITY_FALLBACK_KEY);
  else storage.setItem(COMPATIBILITY_FALLBACK_KEY, "");
}
