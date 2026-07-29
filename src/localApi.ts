import { externalFetch } from "./externalAdapters";

const tokenKey = "hearthland.auth.token.v1";
const accountKey = "hearthland.auth.account.v1";
const localApiTimeoutMs = 10_000;

export class LocalApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "LocalApiError";
  }
}

export async function localApiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!path.startsWith("/api/")) throw new Error("The local API request path is invalid.");
  const token = sessionStorage.getItem(tokenKey);
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), localApiTimeoutMs);
  const abortFromCaller = () => controller.abort();
  init.signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    const response = await externalFetch("local-api", path, {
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
      throw new LocalApiError("The local service returned an unexpected response. Confirm that it is running and reachable.");
    }
  } catch (error) {
    if (controller.signal.aborted && !init.signal?.aborted) {
      throw new LocalApiError("The local service did not respond. Confirm that it is running and reachable.");
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timeout);
    init.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export async function localApiBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  if (!path.startsWith("/api/")) throw new Error("The local API request path is invalid.");
  const token = sessionStorage.getItem(tokenKey);
  const response = await externalFetch("local-api", path, { ...init, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...init.headers } });
  if (!response.ok) throw new LocalApiError("The local service could not retrieve this document.", response.status);
  return response.blob();
}
