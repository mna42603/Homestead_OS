import { safePath, type SuiteConfig } from "./suiteConfig";

export type SuiteMeal = {
  day?: string;
  dinner?: { title?: string; serves?: number; image?: string } | null;
  state?: string;
};

export type SuiteStatusPayload = {
  contractVersion?: number;
  app?: { id?: string; name?: string; href?: string };
  generatedAt?: string;
  freshUntil?: string;
  meal?: SuiteMeal;
  service?: { health?: string; version?: string };
  grocery?: { needed?: number };
  scans?: {
    counts?: { waiting?: number; active?: number; readyForReview?: number; completed?: number };
    activeStage?: string | null;
    activeStageLabel?: string | null;
    readerOnline?: boolean;
  };
  actions?: Array<{ id: string; label: string; href: string }>;
};

export type SuiteCardState =
  | "disabled"
  | "signed-out"
  | "unreachable"
  | "stale"
  | "offline"
  | "processing"
  | "empty"
  | "normal";

export type SuiteStatusView = "shared" | "management";

export function suiteStatusUrl(config: SuiteConfig, view: SuiteStatusView) {
  return `${config.kitchenStatusPath}?view=${view}`;
}

export function sanitizeSuitePayload(value: unknown): SuiteStatusPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as SuiteStatusPayload;
  if (payload.app?.href && !safePath(payload.app.href) && payload.app.href !== "/") {
    payload.app = { ...payload.app, href: "/kitchen/" };
  }
  if (payload.meal?.dinner?.image && !safePath(payload.meal.dinner.image)) {
    payload.meal = { ...payload.meal, dinner: { ...payload.meal.dinner, image: undefined } };
  }
  if (Array.isArray(payload.actions)) {
    payload.actions = payload.actions.filter((action) => safePath(action.href));
  }
  return payload;
}

export function resolveSuiteCardState(input: {
  disabled?: boolean;
  signedIn?: boolean;
  reachable?: boolean;
  payload?: SuiteStatusPayload | null;
  now?: number;
}): SuiteCardState {
  if (input.disabled) return "disabled";
  if (input.signedIn === false) return "signed-out";
  if (input.reachable === false) return "unreachable";
  const payload = input.payload;
  if (!payload) return "unreachable";
  const now = input.now ?? Date.now();
  const fresh = Date.parse(payload.freshUntil ?? "");
  if (Number.isFinite(fresh) && now > fresh) return "stale";
  const scans = payload.scans;
  const pending = (scans?.counts?.waiting ?? 0) + (scans?.counts?.active ?? 0);
  if (scans && scans.readerOnline === false && pending > 0) return "offline";
  if (pending > 0) return "processing";
  if (!payload.meal || payload.meal.state === "none" || payload.meal.state === "unavailable") return "empty";
  return "normal";
}

export async function fetchSuiteStatus(
  config: SuiteConfig,
  view: SuiteStatusView,
  fetcher: typeof fetch = fetch,
): Promise<{ reachable: boolean; signedIn: boolean; payload: SuiteStatusPayload | null }> {
  try {
    const response = await fetcher(suiteStatusUrl(config, view), {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (response.status === 401 || response.status === 403) {
      return { reachable: true, signedIn: false, payload: null };
    }
    if (!response.ok) return { reachable: false, signedIn: true, payload: null };
    return { reachable: true, signedIn: true, payload: sanitizeSuitePayload(await response.json()) };
  } catch {
    return { reachable: false, signedIn: true, payload: null };
  }
}
