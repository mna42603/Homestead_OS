import { useEffect, useState } from "react";

export function StartupReconnect({ retry }: { retry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  async function runRetry() {
    if (busy) return;
    setBusy(true);
    try { await retry(); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const delay = Math.min(8000, 1000 * 2 ** Math.min(attempt, 3));
    const timer = window.setTimeout(() => {
      setAttempt(value => value + 1);
      void runRetry();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [attempt]);

  return <main className="startup-screen startup-reconnect">
    <section className="startup-card" aria-labelledby="startup-reconnect-title">
      <span className="eyebrow">Homestead OS</span>
      <h1 id="startup-reconnect-title">Reconnecting</h1>
      <p role="status">The local homestead service is restarting. Saved settings and records stay on this computer and will load when the service responds.</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void runRetry()}>{busy ? "Checking the local service…" : "Retry"}</button>
    </section>
  </main>;
}
