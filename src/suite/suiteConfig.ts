export const SUITE_CONFIG_STORAGE_KEY = "hearthland.suite.config.v1";
export const SUITE_CONFIG_URL = "/suite-config.json";

export type SuiteApp = { id: string; label: string; href: string };
export type SuiteConfig = {
  enabled: true;
  homeHref: string;
  kitchenStatusPath: string;
  apps: SuiteApp[];
};

const APP_ID = /^[a-z][a-z0-9-]{0,31}$/;
const LABEL = /^[\w .,&'+/-]{1,40}$/;

export function safePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 200) return null;
  if (/[:\\?#\s<>'"]/.test(path) || path.includes("..") || path.includes("//")) return null;
  if (/%2e|%2f|%5c/i.test(path)) return null;
  if (path !== "/" && !/^\/[A-Za-z0-9._~!$&()*+,;=@%-]+(?:\/[A-Za-z0-9._~!$&()*+,;=@%-]+)*\/?$/.test(path)) return null;
  return path;
}

function safeApp(entry: unknown): SuiteApp | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const record = entry as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const label = typeof record.label === "string" ? record.label.trim() : "";
  const href = safePath(record.href);
  if (!APP_ID.test(id) || !LABEL.test(label) || !href) return null;
  return { id, label, href };
}

export function resolveSuiteConfig(raw: unknown): SuiteConfig | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.enabled !== true) return null;
  const homeHref = safePath(record.homeHref ?? "/");
  if (!homeHref) return null;
  const kitchenHref = safePath(record.kitchenHref ?? "/kitchen/") ?? "/kitchen/";
  const kitchenStatusPath = safePath(record.kitchenStatusPath ?? `${kitchenHref.replace(/\/$/, "")}/api/suite/status`)
    ?? "/kitchen/api/suite/status";
  const apps: SuiteApp[] = [{ id: "homestead", label: "Homestead OS", href: homeHref }];
  const seen = new Set(["homestead"]);
  if (Array.isArray(record.apps)) {
    for (const entry of record.apps) {
      const app = safeApp(entry);
      if (!app || seen.has(app.id)) continue;
      seen.add(app.id);
      apps.push(app);
    }
  }
  if (!seen.has("kitchen")) apps.push({ id: "kitchen", label: "Kitchen", href: kitchenHref.endsWith("/") ? kitchenHref : `${kitchenHref}/` });
  return { enabled: true, homeHref, kitchenStatusPath, apps };
}

export function readStoredSuiteConfig(storage: Pick<Storage, "getItem"> = localStorage): SuiteConfig | null {
  try {
    return resolveSuiteConfig(JSON.parse(storage.getItem(SUITE_CONFIG_STORAGE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export async function loadSuiteConfig(
  fetcher: typeof fetch = fetch,
  storage: Pick<Storage, "getItem"> = localStorage,
  options: { allowStorageFallback?: boolean } = {},
): Promise<SuiteConfig | null> {
  try {
    const response = await fetcher(SUITE_CONFIG_URL, { cache: "no-store" });
    if (response.ok) return resolveSuiteConfig(await response.json());
  } catch {
    // Shipped config is unavailable; a test/dev helper may read local storage.
  }
  if (options.allowStorageFallback === false) return null;
  return typeof localStorage !== "undefined" ? readStoredSuiteConfig(storage) : null;
}
