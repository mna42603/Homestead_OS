import { useEffect, useState } from "react";
import { productionDataPlatform } from "./dataPlatformRuntime";

/** Keep recovery reachable while the rest of the application is inert behind a dialog. */
export function PendingSaveRecovery() {
  const [, update] = useState(0);
  const [retrying, setRetrying] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    const changed = () => update(value => value + 1);
    const events = ["hearthland-data-platform-error", "hearthland-data-platform-ready", "hearthland-data-platform-saving"];
    events.forEach(event => window.addEventListener(event, changed));
    return () => events.forEach(event => window.removeEventListener(event, changed));
  }, []);
  async function retry() {
    if (retrying) return;
    setRetrying(true);
    try { await productionDataPlatform.retryWrites(); setMessage("Pending save confirmed. Your entry remains here for review."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "The save could not be confirmed. Retry when connected."); }
    finally { setRetrying(false); }
  }
  if (!productionDataPlatform.hasPendingWrites && !message) return null;
  return <div role="status" aria-live="polite"><p>{message || "The local service has not confirmed your save. Your entry is still here."}</p>{productionDataPlatform.hasPendingWrites && <button type="button" disabled={retrying} onClick={() => void retry()}>{retrying ? "Retrying…" : "Retry pending saves"}</button>}</div>;
}
