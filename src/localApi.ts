const tokenKey = "hearthland.auth.token.v1";
const accountKey = "hearthland.auth.account.v1";
const localApiTimeoutMs = 10_000;
let pendingMutations = 0;
export const hasPendingLocalMutations = () => pendingMutations > 0;
export type LocalApiOptions = { timeoutMs?: number | null };

export type LocalApiErrorKind = "http" | "timeout" | "invalid-response" | "unreachable";

export class LocalApiError extends Error {
  constructor(message: string, readonly status?: number, readonly kind: LocalApiErrorKind = status == null ? "unreachable" : "http") {
    super(message);
    this.name = "LocalApiError";
  }
}

export async function localApiRequest<T>(path: string, init: RequestInit = {}, options: LocalApiOptions = {}): Promise<T> {
  if (!path.startsWith("/api/")) throw new Error("The local API request path is invalid.");
  if (init.signal?.aborted) throw init.signal.reason ?? new DOMException("The request was cancelled.", "AbortError");
  const timeoutMs = options.timeoutMs === undefined ? localApiTimeoutMs : options.timeoutMs;
  if (timeoutMs !== null && (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) throw new Error("The local API timeout is invalid.");
  const token = sessionStorage.getItem(tokenKey);
  const controller = new AbortController();
  const timeout = timeoutMs === null ? undefined : globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const mutation = !["GET", "HEAD"].includes((init.method ?? "GET").toUpperCase());
  if (mutation) pendingMutations++;
  const abortFromCaller = () => controller.abort();
  init.signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    const response = await fetch(path, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...init.headers,
      },
    });
    if (!response.ok) {
      let message = "The local service could not complete that request.";
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        // Keep the safe fallback message.
      }
      if (response.status === 401) {
        sessionStorage.removeItem(tokenKey);
        sessionStorage.removeItem(accountKey);
        window.dispatchEvent(new Event("hearthland-auth-change"));
      }
      throw new LocalApiError(message, response.status);
    }
    if (response.status === 204) return undefined as T;
    try {
      return (await response.json()) as T;
    } catch {
      throw new LocalApiError("The local service returned an unexpected response. Confirm that it is running and reachable.", undefined, "invalid-response");
    }
  } catch (error) {
    if (controller.signal.aborted && !init.signal?.aborted) {
      throw new LocalApiError("The local service did not respond. Confirm that it is running and reachable.", undefined, "timeout");
    }
    throw error;
  } finally {
    if (timeout !== undefined) globalThis.clearTimeout(timeout);
    if (mutation) pendingMutations--;
    init.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export async function localApiBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  if (!path.startsWith("/api/")) throw new Error("The local API request path is invalid.");
  const token = sessionStorage.getItem(tokenKey);
  const response = await fetch(path, { ...init, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...init.headers } });
  if (!response.ok) throw new LocalApiError("The local service could not retrieve this document.", response.status);
  return response.blob();
}
