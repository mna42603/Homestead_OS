import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SuiteConfig } from "./suiteConfig";
import "./suiteRail.css";

function publishSuiteRailHeight(rail: HTMLElement | null) {
  if (!rail) {
    document.documentElement.style.removeProperty("--suite-rail-h");
    return;
  }
  const height = Math.ceil(rail.getBoundingClientRect().height);
  document.documentElement.style.setProperty("--suite-rail-h", `${height}px`);
}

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
  const railRef = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 63.99rem)").matches);
  const [largeText, setLargeText] = useState(() => typeof window !== "undefined" && (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) >= 24);

  const alignAppsMenu = () => {
    const details = detailsRef.current;
    const menu = details?.querySelector("ul");
    if (!(menu instanceof HTMLElement) || !details?.open) return;
    const pad = 12;
    menu.style.left = compact ? "0" : "";
    menu.style.right = compact ? "auto" : "";
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth - pad) {
      menu.style.left = "auto";
      menu.style.right = "0";
    }
    if (menu.getBoundingClientRect().left < pad) {
      menu.style.left = "0";
      menu.style.right = "auto";
    }
  };

  useEffect(() => {
    const media = window.matchMedia("(max-width: 63.99rem)");
    const update = () => {
      const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setCompact(media.matches || rootFont >= 24);
      setLargeText(rootFont >= 24);
    };
    update();
    media.addEventListener("change", update);
    window.addEventListener("resize", update);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  useLayoutEffect(() => {
    const rail = railRef.current;
    const measure = () => publishSuiteRailHeight(rail);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (rail) observer?.observe(rail);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      publishSuiteRailHeight(null);
    };
  }, [compact, largeText, config.apps.length]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !detailsRef.current?.open) return;
      event.preventDefault();
      detailsRef.current.open = false;
      detailsRef.current.querySelector("summary")?.focus();
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const details = detailsRef.current;
      if (!details?.open) return;
      if (event.target instanceof Node && details.contains(event.target)) return;
      details.open = false;
    };
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("resize", alignAppsMenu);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("resize", alignAppsMenu);
    };
  }, [compact]);

  const current = config.apps.find((app) => app.id === currentAppId) ?? config.apps[0];

  return (
    <>
      <a className="suite-skip" href={`#${skipTargetId}`}>Skip to Homestead OS content</a>
      <nav ref={railRef} className="suite-rail" aria-label="Homestead OS suite" data-compact={compact || undefined} data-large-text={largeText || undefined}>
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
          <details className="suite-apps" ref={detailsRef} onToggle={() => requestAnimationFrame(alignAppsMenu)}>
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
