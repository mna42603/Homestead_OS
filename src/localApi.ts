const tokenKey = "hearthland.auth.token.v1";
const accountKey = "hearthland.auth.account.v1";

export async function localApiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!path.startsWith("/api/")) throw new Error("The local API request path is invalid.");
  const token = sessionStorage.getItem(tokenKey);
  const response = await fetch(path, {
    ...init,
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
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function localApiBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  if (!path.startsWith("/api/")) throw new Error("The local API request path is invalid.");
  const token = sessionStorage.getItem(tokenKey);
  const response = await fetch(path, { ...init, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...init.headers } });
  if (!response.ok) throw new Error("The local service could not retrieve this document.");
  return response.blob();
}