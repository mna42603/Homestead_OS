import { useEffect, useState, type FormEvent } from "react";
import { bootstrapOwner, bootstrapStatus, login } from "./userAccounts";
import { RecoverOwnerForm } from "./OwnerRecoveryKey";

export function signedInDestination(hash: string, firstOwner = false) {
  if (firstOwner) return "#setup/profile";
  return hash && hash !== "#setup/users" ? hash : "#tasks";
}

/** Signed-out entry: no household roster, domain records, or module UI. */
export function AccountEntry() {
  const [mode, setMode] = useState<"checking" | "login" | "bootstrap" | "offline">("checking");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setMode("checking"); setMessage("");
    void bootstrapStatus().then(status => {
      if (active) setMode(status.needs_owner ? "bootstrap" : "login");
    }).catch(() => {
      if (active) { setMode("offline"); setMessage("Cannot reach your homestead. Check that the host is running and your connection is available."); }
    });
    return () => { active = false; };
  }, [attempt]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !["login", "bootstrap"].includes(mode)) return;
    const data = new FormData(event.currentTarget);
    setBusy(true); setMessage("");
    try {
      const username = String(data.get("username") ?? ""), password = String(data.get("password") ?? "");
      if (mode === "bootstrap") await bootstrapOwner({ username, password, display_name: String(data.get("displayName") ?? ""), role: "owner", permissions: { "*": "manage" } }, String(data.get("bootstrapToken") ?? ""));
      else await login(username, password);
      // A new JS context preserves the established account-cache isolation boundary.
      window.location.hash = signedInDestination(window.location.hash, mode === "bootstrap");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign in failed. Try again.");
      setBusy(false);
    }
  }
  return <main className="startup-entry">
    <header><span>Welcome to</span><h1>Homestead OS</h1></header>
    <form onSubmit={event => void submit(event)}>
      <h2>{mode === "bootstrap" ? "Create the homestead owner" : "Sign in"}</h2>
      {mode === "bootstrap" && <p>This account manages your homestead. Use a unique password with at least 10 characters. Enter the one-time bootstrap token configured on the host.</p>}
      <fieldset disabled={busy}>
        {mode === "bootstrap" && <label>Your name<input name="displayName" autoComplete="name" required /></label>}
        {mode === "bootstrap" && <label>Bootstrap token<input name="bootstrapToken" type="password" autoComplete="off" required /></label>}
        <label>Username<input name="username" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete={mode === "bootstrap" ? "new-password" : "current-password"} minLength={mode === "bootstrap" ? 10 : undefined} required /></label>
        <button disabled={mode === "checking" || mode === "offline"} type="submit">{busy ? "Opening your homestead…" : mode === "bootstrap" ? "Create owner account" : "Sign in"}</button>
      </fieldset>
      {mode === "checking" && <p role="status">Connecting to your homestead…</p>}
      {message && <p role="alert">{message}</p>}
      {mode === "offline" && <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry connection</button>}
    </form>
    {mode === "login" && <RecoverOwnerForm />}
  </main>;
}
