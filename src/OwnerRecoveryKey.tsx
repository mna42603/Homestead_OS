import { useEffect, useState, type FormEvent } from "react";
import { confirmAccountPassword, localApiRequest } from "./userAccounts";

export function OwnerRecoveryKey({ available }: { available: boolean }) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [key, setKey] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const status = await localApiRequest<{ configured: boolean }>("/api/auth/recovery-key");
      setConfigured(status.configured); setMessage("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Recovery status is unavailable."); }
  }
  useEffect(() => {
    const changed = () => { setKey(""); setPassword(""); if (available) void refresh(); };
    changed(); window.addEventListener("hearthland-recovery-change", changed);
    return () => window.removeEventListener("hearthland-recovery-change", changed);
  }, [available]);
  async function change(event: FormEvent, revoke = false) {
    event.preventDefault(); if (busy || !available) return;
    setBusy(true); setMessage(""); setKey("");
    try {
      await confirmAccountPassword(password);
      if (revoke) {
        await localApiRequest("/api/auth/recovery-key", { method: "DELETE" });
        setConfigured(false); setMessage("Recovery key revoked.");
      } else {
        const result = await localApiRequest<{ recovery_key: string }>("/api/auth/recovery-key", { method: "POST" });
        setKey(result.recovery_key); setConfigured(true);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Recovery key could not be changed. Check its status before trying again."); }
    finally { setPassword(""); setBusy(false); }
  }
  return <section className="planning-panel" aria-label="Owner recovery key">
    <h2>Keep access to your owner account</h2>
    <p>A recovery key lets you reset your password if you forget it. Create it while you can sign in, and store it in your password manager or another safe place outside this app. Anyone with your username and key can reset your password.</p>
    <p role="status">{configured === null ? "Recovery key status has not been verified." : configured ? "A recovery key is configured." : "No recovery key is configured."}</p>
    {key ? <div>
      <label>Your recovery key<textarea readOnly rows={3} value={key} autoComplete="off" spellCheck={false} /></label>
      <p>This key is shown only now. It works once. Creating another key replaces it. Password changes, account deactivation, and full restore invalidate it.</p>
      <button type="button" onClick={() => { setKey(""); setMessage("Recovery key hidden. Keep your saved copy safe."); }}>I have saved my recovery key</button>
    </div> : <form onSubmit={event => void change(event)}>
      <fieldset disabled={!available || busy}>
        <label>Your current password<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
        {configured && <p>Creating a replacement immediately invalidates your previous key.</p>}
        <button type="submit">{busy ? "Saving…" : configured ? "Replace recovery key" : "Create recovery key"}</button>
        {configured && <button type="button" disabled={!password} onClick={event => void change(event, true)}>Revoke recovery key</button>}
        <button type="button" onClick={() => void refresh()}>Check recovery status</button>
      </fieldset>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}

export function RecoverOwnerForm() {
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [key, setKey] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    if (password !== confirmation) { setMessage("The new passwords do not match."); return; }
    setBusy(true); setMessage("");
    try {
      await localApiRequest("/api/auth/recover-with-key", { method: "POST", body: JSON.stringify({ username, recovery_key: key, new_password: password }) });
      setMessage("Password reset. Sign in above with your new password, then create a new recovery key. All previous sessions have been signed out.");
      setKey(""); setPassword(""); setConfirmation("");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Recovery could not be completed."); }
    finally { setBusy(false); }
  }
  return <section className="planning-panel" aria-label="Recover owner account">
    <button type="button" aria-expanded={open} disabled={busy} onClick={() => { setOpen(!open); setKey(""); setPassword(""); setConfirmation(""); setMessage(""); }}>Forgot your owner password?</button>
    {open && <form onSubmit={event => void submit(event)}>
      <p>Use the recovery key you saved before losing access. Without a saved key, another owner must reset your account. A backup passphrase alone does not reset your account password.</p>
      <fieldset disabled={busy}>
        <label>Owner username<input autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} /></label>
        <label>Saved recovery key<input type="password" autoComplete="off" required value={key} onChange={event => setKey(event.target.value)} /></label>
        <label>New owner password<input type="password" autoComplete="new-password" required minLength={10} value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>Confirm new owner password<input type="password" autoComplete="new-password" required minLength={10} value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <button type="submit">{busy ? "Recovering…" : "Reset owner password"}</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>}
  </section>;
}
