const tokenKey = "hearthland.auth.token.v1";
const accountKey = "hearthland.auth.account.v1";

export async function localApiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error("The local service returned an unexpected response. Confirm that it is running and reachable.");
  }
}
