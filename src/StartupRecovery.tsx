import { loadSessionAccount, logout } from "./userAccounts";
import { useState } from "react";
import { DataPlatformClient } from "./dataPlatform";
import { INSTALLED_RECORDS_ONLY_KEY } from "./dataPlatformRuntime";

export function StartupRecovery({ error, retry }: { error: string; retry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      // logout clears the local session even if the service is unavailable.
      await logout().catch(() => {});
      window.location.hash = "#setup/users";
      await retry();
    } finally { setBusy(false); }
  }
  async function resume(installedOnly = false) {
    if (busy) return;
    setBusy(true);
    setFailure("");
    try {
      if (installedOnly) {
        const context = await new DataPlatformClient().context();
        localStorage.setItem(INSTALLED_RECORDS_ONLY_KEY, context.farmContextId);
      }
      await retry();
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : "The local service is unavailable.");
    } finally { setBusy(false); }
  }
  return <main className="planning-panel">
    <h1>Startup paused</h1>
    <p role="alert">{failure || error}</p>
    <p>Your browser copy is retained. If the local service stopped, reopen Homestead OS and retry.</p>
    <button disabled={busy} onClick={() => void resume()}>{busy ? "Checking saved records…" : "Retry startup"}</button>
    {loadSessionAccount() && <button disabled={busy} onClick={() => void signOut()}>Sign out and use another account</button>}
    <h2>Use the records already installed on this computer</h2>
    <p>This skips automatic browser import for this farm. Browser-only changes remain in this browser for later review and will not appear in the installed records.</p>
    <button disabled={busy} onClick={() => void resume(true)}>Continue with installed records</button>
  </main>;
}
