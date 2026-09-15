import { useState, type FormEvent } from "react";
import { confirmAccountPassword, localApiRequest, type UserAccount } from "./userAccounts";

export function AccountSecurity({ account, accounts, available, refreshed }: { account: UserAccount; accounts: UserAccount[]; available: boolean; refreshed: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setMessage("");
    try {
      if (target) {
        await confirmAccountPassword(password);
        await localApiRequest(`/api/auth/users/${encodeURIComponent(target)}/recover`, { method: "POST", body: JSON.stringify({ new_password: nextPassword }) });
        await refreshed();
        setMessage("Owner access restored. Their previous sessions have been signed out.");
      } else {
        await localApiRequest("/api/auth/password", { method: "POST", body: JSON.stringify({ current_password: password, new_password: nextPassword }) });
        window.dispatchEvent(new Event("hearthland-recovery-change"));
        setMessage("Password changed. Other sessions have been signed out. Create a new recovery key if you use one.");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Password could not be changed."); }
    finally { setPassword(""); setNextPassword(""); setBusy(false); }
  }
  const otherOwners = accounts.filter(user => user.role === "owner" && user.id !== account.id);
  return <details className="planning-panel"><summary>Password & owner recovery</summary>
    <p>Change your password here. Recovering another owner requires your password and an existing owner account. A password change invalidates the account's saved recovery key; create a new one afterward.</p>
    <form onSubmit={event => void submit(event)} aria-label="Password and owner recovery">
      <fieldset disabled={!available || busy}>
        {account.role === "owner" && <label>Account to recover<select value={target} onChange={event => { setTarget(event.target.value); setMessage(""); setPassword(""); setNextPassword(""); }}><option value="">Change my own password</option>{otherOwners.map(user => <option key={user.id} value={user.id}>{user.display_name}</option>)}</select></label>}
        <label>Your current password<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>New password<input type="password" autoComplete="new-password" required minLength={10} value={nextPassword} onChange={event => setNextPassword(event.target.value)} /></label>
        <button type="submit">{busy ? "Saving…" : target ? "Recover owner access" : "Change password"}</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
