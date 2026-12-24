import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, LoaderCircle, Soup, WifiOff } from "lucide-react";
import { loadSessionAccount } from "../userAccounts";
import { appRuntime } from "../demo/appMode";
import { fetchSuiteStatus, resolveSuiteCardState, type SuiteCardState, type SuiteStatusPayload, type SuiteStatusView } from "./suiteStatus";
import type { SuiteConfig } from "./suiteConfig";
import "./suiteCard.css";

const STATE_COPY: Record<Exclude<SuiteCardState, "disabled">, { text: string; icon: typeof Soup }> = {
  "signed-out": { text: "Sign in to see Kitchen", icon: AlertTriangle },
  unreachable: { text: "Can't reach Kitchen", icon: WifiOff },
  stale: { text: "Kitchen status is stale", icon: Clock3 },
  offline: { text: "Scanner offline", icon: WifiOff },
  processing: { text: "Reading recipes", icon: LoaderCircle },
  empty: { text: "No dinner planned", icon: Soup },
  normal: { text: "Up to date", icon: CheckCircle2 },
};

function minutesAgo(from: string | undefined, now: number) {
  const generated = Date.parse(from ?? "");
  if (!Number.isFinite(generated)) return 1;
  return Math.max(1, Math.round(Math.max(0, now - generated) / 60000));
}

export function SuiteCard({
  config,
  view,
}: {
  config: SuiteConfig | null;
  view?: SuiteStatusView;
}) {
  const account = loadSessionAccount();
  const resolvedView: SuiteStatusView = view ?? (account && ["owner", "parent"].includes(account.role) ? "management" : "shared");
  const [payload, setPayload] = useState<SuiteStatusPayload | null>(null);
  const [reachable, setReachable] = useState(true);
  const [signedIn, setSignedIn] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!config) return;
    let active = true;
    const load = async () => {
      const result = await fetchSuiteStatus(config, resolvedView);
      if (!active) return;
      setReachable(result.reachable);
      setSignedIn(appRuntime.isDemo ? true : result.signedIn);
      setPayload(result.payload);
      setNow(Date.now());
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [config, resolvedView]);

  if (!config) return null;

  const state = resolveSuiteCardState({
    disabled: false,
    signedIn: appRuntime.isDemo ? true : signedIn && Boolean(account || appRuntime.isDemo),
    reachable,
    payload,
    now,
  });
  if (state === "disabled") return null;

  const copy = STATE_COPY[state];
  const Icon = copy.icon;
  const shared = resolvedView === "shared";
  const dinner = payload?.meal?.dinner;
  const openHref = payload?.app?.href && payload.app.href.startsWith("/") ? payload.app.href : "/kitchen/";

  return (
    <section className="suite-card" data-state={state} aria-labelledby="kitchen-suite-card-title">
      <header className="suite-card-header">
        <div className="suite-card-brand">
          <span className="suite-card-icon" aria-hidden="true"><Soup /></span>
          <div>
            <strong className="suite-card-name" id="kitchen-suite-card-title">Kitchen</strong>
            <span className="suite-card-sub">Household meal status</span>
          </div>
        </div>
        <p className={`suite-card-pill suite-card-pill-${state}`}>
          <Icon aria-hidden="true" />
          <span>{state === "stale" ? `Updated ${minutesAgo(payload?.generatedAt, now)} min ago` : copy.text}</span>
        </p>
      </header>
      {state === "signed-out" && <p className="suite-card-empty">Sign in to see Kitchen</p>}
      {state === "unreachable" && !payload && <p className="suite-card-note">Kitchen status unavailable</p>}
      {payload && state !== "signed-out" && (
        <>
          {state === "unreachable" && <p className="suite-card-note">Last known</p>}
          <div className="suite-card-meal">
            <h3 className="suite-card-kicker">Tonight's dinner</h3>
            {!payload.meal || payload.meal.state === "unavailable" ? (
              <p className="suite-card-note">Dinner unavailable</p>
            ) : payload.meal.state !== "planned" || !dinner ? (
              <p className="suite-card-dinner-title">No dinner planned</p>
            ) : (
              <div className="suite-card-dinner">
                {dinner.image && dinner.image.startsWith("/") && <img className="suite-card-thumb" src={dinner.image} alt="" />}
                <div>
                  <p className="suite-card-dinner-title">{dinner.title || "Dinner"}</p>
                  <p className="suite-card-note">{dinner.serves ? `Serves ${dinner.serves} · from the meal plan` : "From the meal plan"}</p>
                </div>
              </div>
            )}
          </div>
          {!shared && (
            <div className="suite-card-counts">
              <div className="suite-card-count"><strong>{payload.grocery?.needed ?? 0}</strong><span>grocery items needed</span></div>
              <div className="suite-card-count"><strong>{payload.scans?.counts?.readyForReview ?? 0}</strong><span>recipes ready to review</span></div>
            </div>
          )}
        </>
      )}
      <div className="suite-card-actions">
        <a className="suite-card-primary" href={openHref}>Open Kitchen</a>
      </div>
      {payload?.generatedAt && state !== "signed-out" && (
        <p className="suite-card-fresh">Updated {minutesAgo(payload.generatedAt, now)} min ago</p>
      )}
    </section>
  );
}
