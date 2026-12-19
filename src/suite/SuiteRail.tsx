import { useEffect, useRef, useState } from "react";
import type { SuiteConfig } from "./suiteConfig";
import "./suiteRail.css";

export function SuiteRail({
  config,
  currentAppId = "homestead",
  skipTargetId = "overview",
}: {
  config: SuiteConfig;
  currentAppId?: string;
  skipTargetId?: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 63.99rem)").matches);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 63.99rem)");
    const update = () => {
      const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setCompact(media.matches || rootFont >= 24);
    };
    update();
    media.addEventListener("change", update);
    window.addEventListener("resize", update);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !detailsRef.current?.open) return;
      event.preventDefault();
      detailsRef.current.open = false;
      detailsRef.current.querySelector("summary")?.focus();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, []);

  const current = config.apps.find((app) => app.id === currentAppId) ?? config.apps[0];

  return (
    <>
      <a className="suite-skip" href={`#${skipTargetId}`}>Skip to Homestead OS content</a>
      <nav className="suite-rail" aria-label="Homestead OS suite" data-compact={compact || undefined}>
        <div className="suite-rail-start">
          <a className="suite-home" href={config.homeHref}>
            <span className="suite-home-mark" aria-hidden="true">⌂</span> Homestead OS
          </a>
          <span className="suite-crumb-sep" aria-hidden="true">/</span>
          <span className="suite-current-app">{current?.label ?? "Homestead OS"}</span>
        </div>
        <div className="suite-rail-apps">
          <div className="suite-app-links">
            {config.apps.map((app) => (
              <a key={app.id} href={app.href} aria-current={app.id === currentAppId ? "page" : undefined}>{app.label}</a>
            ))}
          </div>
          <details className="suite-apps" ref={detailsRef}>
            <summary>Apps <span aria-hidden="true">⌄</span></summary>
            <ul>
              {config.apps.map((app) => (
                <li key={app.id}>
                  <a href={app.href} aria-current={app.id === currentAppId ? "page" : undefined}>
                    {app.id === currentAppId && <span className="suite-check" aria-hidden="true">✓</span>}
                    {app.label}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </nav>
    </>
  );
}
