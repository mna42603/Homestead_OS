export type ConnectedAccessState = "connected" | "unavailable" | "unsupported";
export type ConnectedBrowser = "ios-safari" | "android-chrome" | "unsupported";

export function detectConnectedBrowser(userAgent: string): ConnectedBrowser {
  if (/iPhone|iPad|iPod/i.test(userAgent) && /Safari/i.test(userAgent) && !/CriOS|FxiOS/i.test(userAgent)) return "ios-safari";
  if (/Android/i.test(userAgent) && /Chrome\//i.test(userAgent)) return "android-chrome";
  return "unsupported";
}

export function connectedAccessState(online: boolean, browser: ConnectedBrowser): ConnectedAccessState {
  if (browser === "unsupported") return "unsupported";
  return online ? "connected" : "unavailable";
}

export const connectedAccessGuidance: Record<ConnectedAccessState, string> = {
  connected: "Connected access is available. Sign in to the home installation; permissions are checked by the local service for every request.",
  unavailable: "Connection unavailable. This client does not offer offline work queues or later synchronization. Reconnect, refresh, and sign in again before changing records.",
  unsupported: "This browser is not in the V1 connected-access matrix. Use iOS/iPadOS Safari 17.4+ or Android Chrome 120+ on a supported phone or tablet.",
};