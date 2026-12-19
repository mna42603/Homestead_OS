import { OwnerRecoveryKey, RecoverOwnerForm } from './OwnerRecoveryKey';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, LockKeyhole, Plus, ShieldCheck, Trash2, UserRound, UsersRound } from 'lucide-react';
import {
  bootstrapOwner, bootstrapStatus, createAccount, currentAccount, deactivateAccount, listAccounts, loadSessionAccount,
  login, logout, LocalApiError, type AccountRole, type CreateAccount, type PermissionLevel, type UserAccount,
} from './userAccounts';
import { synchronizeAccountCache } from './identityManagementModel';
import { MembershipManagement } from './MembershipManagement';
import { controlClass } from './controlSystem';
import { useModalSurface } from './components/AccessibleDialog';
import './userAccounts.css';
import { AccountSecurity } from './AccountSecurity';
import { confirmAccountPassword } from './userAccounts';
import { productionDataPlatform } from './dataPlatformRuntime';
import { appRuntime } from './demo/appMode';

const roles: Array<{ id: AccountRole; label: string; detail: string }> = [
  { id: 'owner', label: 'Owner', detail: 'Full control, including recovery of another owner. Choose a trusted person.' },
  { id: 'parent', label: 'Parent', detail: 'Manages family, work, and most setup areas.' },
  { id: 'child', label: 'Child', detail: 'Sees family missions, calendar, progress, and approved modules.' },
  { id: 'employee', label: 'Employee', detail: 'Receives assigned work and permitted farm modules.' },
  { id: 'volunteer', label: 'Volunteer', detail: 'Receives limited assigned work without family competition.' },
];
const modules = [['tasks', 'Tasks'], ['calendar', 'Calendar'], ['livestock', 'Livestock'], ['garden', 'Garden'], ['property', 'Property'], ['land', 'Land management'], ['weather', 'Weather']] as const;
const blankAccount = (): CreateAccount => ({ username: '', display_name: '', password: '', role: 'child', birth_date: '', sex: '', color: '#6c8c67', permissions: { tasks: 'participate', calendar: 'participate' } });
const isSessionError = (error: unknown) => error instanceof LocalApiError && error.status === 401;

export function UserAccountsPage() {
  const [mode, setMode] = useState<'loading' | 'offline' | 'bootstrap' | 'login' | 'ready'>('loading');
  const [account, setAccount] = useState<UserAccount | null>(loadSessionAccount), [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [owner, setOwner] = useState<CreateAccount>({ ...blankAccount(), role: 'owner', permissions: { '*': 'manage' } }), [bootstrapToken, setBootstrapToken] = useState(''), [draft, setDraft] = useState<CreateAccount>(blankAccount);
  const [adding, setAdding] = useState(false), [credentials, setCredentials] = useState({ username: '', password: '' }), [message, setMessage] = useState(''), [serviceAvailable, setServiceAvailable] = useState(true);
  const isAdmin = account?.role === 'owner' || account?.role === 'parent';
  const [managementPassword, setManagementPassword] = useState(''), [deactivating, setDeactivating] = useState<UserAccount | null>(null), [managing, setManaging] = useState(false);
  const deactivationRef = useRef<HTMLFormElement | null>(null);
  useEffect(() => { if (deactivating) deactivationRef.current?.querySelector('input')?.focus(); }, [deactivating]);
  function closeAccountForm() { if (managing) return; setAdding(false); setManagementPassword(""); }
  const accountDialogRef = useRef<HTMLFormElement | null>(null);
  useModalSurface(adding, closeAccountForm, accountDialogRef);

  async function loadUsers(signedIn: UserAccount) {
    // Authentication also starts migration in main.tsx. Join that same startup
    // before updating identity, so the retired browser snapshot stays immutable.
    if (!appRuntime.isDemo) await productionDataPlatform.start(localStorage);
    setAccount(signedIn);
    const nextAccounts = signedIn.role === 'owner' || signedIn.role === 'parent' ? await listAccounts() : [signedIn];
    setAccounts(nextAccounts);
    if (signedIn.role === 'owner' || signedIn.role === 'parent') synchronizeAccountCache(nextAccounts, signedIn.id);
    setServiceAvailable(true);
    setMode('ready');
  }
  useEffect(() => { void (async () => {
    try {
      const status = await bootstrapStatus();
      if (status.needs_owner) { setMode('bootstrap'); return; }
      const cached = loadSessionAccount();
      if (!cached) { setMode('login'); return; }
      await loadUsers(await currentAccount());
    } catch (error) {
      if (isSessionError(error)) { setAccount(null); setAccounts([]); setServiceAvailable(true); setMessage(''); setMode('login'); return; }
      setMessage(error instanceof Error ? error.message : 'The account service is not available.');
      const cached = loadSessionAccount();
      if (cached) { setAccount(cached); setAccounts([]); setServiceAvailable(false); setMode('ready'); }
      else setMode('offline');
    }
  })(); }, []);
  async function createOwner(event: React.FormEvent) { event.preventDefault(); setMessage(''); try { await bootstrapOwner(owner, bootstrapToken); window.location.hash = "#setup/users"; window.location.reload(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Owner account could not be created.'); } }
  async function signIn(event: React.FormEvent) { event.preventDefault(); setMessage(''); try { await login(credentials.username, credentials.password); window.location.hash = window.location.hash === "#device-check" ? "#device-check" : "#setup/users"; window.location.reload(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign in failed.'); } }
  async function addUser(event: React.FormEvent) {
    event.preventDefault(); setMessage('');
    if (managing) return; setManaging(true);
    try { await confirmAccountPassword(managementPassword); await createAccount(draft); const next = await listAccounts(); setAccounts(next); if (account) synchronizeAccountCache(next, account.id); setDraft(blankAccount()); setAdding(false); setMessage('Account created. This person can sign in through the configured local account service.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Account could not be created.'); }
    finally { setManagementPassword(''); setManaging(false); }
  }
  async function deactivate(user: UserAccount) {
    if (managing) return; setManaging(true);
    try { await confirmAccountPassword(managementPassword); await deactivateAccount(user.id); const next = await listAccounts(); setAccounts(next); if (account) synchronizeAccountCache(next, account.id); setDeactivating(null); setMessage('Account deactivated. Their sessions have been signed out; history is retained.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Account could not be deactivated.'); }
    finally { setManagementPassword(''); setManaging(false); }
  }
  function setRole(role: AccountRole) {
    const level: PermissionLevel = role === 'parent' ? 'manage' : 'participate';
    const defaults: Record<string, PermissionLevel> = role === 'parent' ? Object.fromEntries(modules.map(([id]) => [id, 'manage' as PermissionLevel])) : { tasks: level, calendar: level };
    setDraft(current => ({ ...current, role, permissions: role === 'owner' ? { '*': 'manage' } : defaults }));
  }
  function toggleModule(id: string) { setDraft(current => { const permissions = { ...(current.permissions ?? {}) }; if (permissions[id] && permissions[id] !== 'none') delete permissions[id]; else permissions[id] = current.role === 'parent' ? 'manage' : 'participate'; return { ...current, permissions }; }); }
  async function retryService() { const cached = loadSessionAccount(); if (!cached) { setMode('login'); return; } setMessage(''); try { await loadUsers(await currentAccount()); } catch (error) { if (isSessionError(error)) { setAccount(null); setAccounts([]); setServiceAvailable(true); setMode('login'); return; } setServiceAvailable(false); setMessage(error instanceof Error ? error.message : 'The account service is not available.'); } }
  const activeCount = useMemo(() => accounts.filter(item => item.active).length, [accounts]);

  if (mode === 'loading') return <div className='account-state' role='status' data-state='loading'><UsersRound/><h2>Loading household accounts...</h2></div>;
  if (mode === 'offline') return <div className='account-state warning' role='status' data-state='offline'><LockKeyhole/><h2>Start the local account service</h2><p>{message}</p><p>Close and reopen Homestead OS to restart its local service, then return to Accounts.</p><small>No signed-in adult session is available, so cached identity details remain protected.</small></div>;
  if (mode === 'bootstrap') return <form className='account-auth-card' onSubmit={createOwner}><ShieldCheck/><span className='eyebrow'>First account</span><h2>Create the homestead owner</h2><p>This account controls setup, users, permissions, and recovery. Use a unique password with at least 10 characters. Enter the one-time bootstrap token configured on the host.</p><label>Your name<input value={owner.display_name} onChange={event => setOwner(current => ({ ...current, display_name: event.target.value }))} required/></label><label>Username<input autoComplete='username' value={owner.username} onChange={event => setOwner(current => ({ ...current, username: event.target.value }))} required/></label><label>Password<input type='password' autoComplete='new-password' minLength={10} value={owner.password} onChange={event => setOwner(current => ({ ...current, password: event.target.value }))} required/></label><label>Bootstrap token<input type='password' autoComplete='off' value={bootstrapToken} onChange={event => setBootstrapToken(event.target.value)} required/></label>{message && <p className='account-error' role='alert'>{message}</p>}<button className={controlClass('primary')}><KeyRound/>Create owner account</button></form>;
  if (mode === 'login') return <><form className='account-auth-card' onSubmit={signIn}><LockKeyhole/><span className='eyebrow'>Protected setup</span><h2>Sign in to manage users</h2><label>Username<input autoComplete='username' value={credentials.username} onChange={event => setCredentials(current => ({ ...current, username: event.target.value }))} required/></label><label>Password<input type='password' autoComplete='current-password' value={credentials.password} onChange={event => setCredentials(current => ({ ...current, password: event.target.value }))} required/></label>{message && <p className='account-error' role='alert'>{message}</p>}<button className={controlClass('primary')}><KeyRound/>Sign in</button></form><RecoverOwnerForm /></>;
  return <div className='users-page'>
    <section className='users-summary'><div><span className='eyebrow'>People & access</span><h2>{serviceAvailable ? activeCount + ' active accounts' : 'Cached identity view'}</h2><p>Give each person their own sign-in and choose which areas they can use. Their activity and history stay linked to them.</p></div><div className='signed-in'><span style={{ background: account?.color }}>{account?.display_name.slice(0, 1).toUpperCase()}</span><div><b>{account?.display_name}</b><small>Signed in as {account?.role}</small></div><button className={controlClass('secondary')} onClick={() => void logout().then(() => { setAccount(null); setMode('login'); }).catch(error => setMessage(error instanceof Error ? error.message : 'Finish saving before signing out.'))}>Sign out</button></div></section>
    {!serviceAvailable && <div className='account-service-banner' role='status' data-state='unavailable'><LockKeyhole/><div><b>Account service unavailable</b><p>Showing cached safe identity data. Existing assignments and history are preserved; new accounts, links, and sensitive changes are blocked.</p></div><button className={controlClass('secondary')} type='button' onClick={() => void retryService()}>Retry</button></div>}
    {message && <p className='account-message' role="status">{message}</p>}
    {isAdmin && <div className='users-actions'><a href='#setup/network'>Add a device</a><button className={controlClass('primary')} onClick={() => { setManagementPassword(""); setDeactivating(null); setAdding(true); }} disabled={!serviceAvailable}><Plus/>Add account</button></div>}
    {serviceAvailable && <div className='user-card-grid'>{accounts.map(user => <article className={user.active ? 'user-card' : 'user-card inactive'} key={user.id}><span className='user-avatar' style={{ background: user.color }}>{user.display_name.slice(0, 1).toUpperCase()}</span><div><h3>{user.display_name}</h3><p>@{user.username}</p><small>{user.role} / {user.active ? 'active' : 'inactive'}</small></div><div className='permission-pills'>{Object.entries(user.permissions).slice(0, 5).map(([id, level]) => <i key={id}>{id === '*' ? 'All areas' : id} / {level}</i>)}</div>{isAdmin && user.id !== account?.id && user.active && <button className={controlClass('destructive') + ' deactivate-user'} aria-label={'Deactivate ' + user.display_name} onClick={() => { setDeactivating(user); setManagementPassword(""); setMessage(""); }}><Trash2/></button>}</article>)}</div>}
    {adding && createPortal(<div className='modal-backdrop' onMouseDown={closeAccountForm}><form ref={accountDialogRef} className='modal account-modal' role='dialog' aria-modal='true' aria-label='Add a person' tabIndex={-1} onSubmit={addUser} onMouseDown={event => event.stopPropagation()}><button type='button' className={controlClass('icon') + ' modal-close'} aria-label='Close account form' onClick={closeAccountForm}>x</button><UserRound/><span className='eyebrow'>New account</span><h2>Add a person</h2><div className='role-options'>{roles.filter(role => role.id !== "owner" || account?.role === "owner").map(role => <button type='button' className={draft.role === role.id ? 'selected' : ''} onClick={() => setRole(role.id)} key={role.id}><b>{role.label}</b><small>{role.detail}</small></button>)}</div><p className='account-form-intro'>Choose the person’s role and sign-in details first. Profile details are optional, while allowed areas remain explicit below.</p><div className='account-form-grid'><label>Display name <span className='task-field-required'>Required</span><input value={draft.display_name} onChange={event => setDraft(current => ({ ...current, display_name: event.target.value }))} required/></label><label>Username <span className='task-field-required'>Required</span><input autoComplete='off' value={draft.username} onChange={event => setDraft(current => ({ ...current, username: event.target.value }))} required/></label><label>Temporary password <span className='task-field-required'>Required</span><input type='password' autoComplete='new-password' minLength={10} value={draft.password} onChange={event => setDraft(current => ({ ...current, password: event.target.value }))} required/><small>At least 10 characters. The person should change it after their first local sign-in.</small></label></div><details className='account-profile-details'><summary>Optional profile details</summary><p>These details support display and scheduling preferences. Leave them blank when they are not needed.</p><div className='account-form-grid'><label>Birth date<input type='date' value={draft.birth_date} onChange={event => setDraft(current => ({ ...current, birth_date: event.target.value }))}/></label><label>Sex (optional)<select value={draft.sex} onChange={event => setDraft(current => ({ ...current, sex: event.target.value }))}><option value=''>Not recorded</option><option value='female'>Female</option><option value='male'>Male</option><option value='intersex'>Intersex</option><option value='prefer-not'>Prefer not to say</option></select></label><label>Calendar color<input type='color' value={draft.color} onChange={event => setDraft(current => ({ ...current, color: event.target.value }))}/></label></div></details><label>Your current password<input type="password" autoComplete="current-password" value={managementPassword} onChange={event => setManagementPassword(event.target.value)} required/><small>Confirm your password to authorize this account.</small></label><section className="workflow-preview"><b>Review access for {draft.display_name || "this person"}</b><p>{draft.role === "owner" ? "Owner: full access, including accounts, setup, and recovery." : draft.role === "parent" ? "Adult manager: manages the selected areas." : "Participant: can participate in the selected areas, subject to assignment and safety rules."}</p><p>{draft.role === "owner" ? "All areas" : Object.entries(draft.permissions ?? {}).filter(([,level])=>level!=="none").map(([id])=>modules.find(([key])=>key===id)?.[1] ?? id).join(", ") || "No areas selected"}</p></section><fieldset className='module-permissions' disabled={draft.role === "owner"}><legend>Allowed areas</legend><p>Age, relationship, and safety checks can further limit assignments. Sex is not used to stereotype work.</p>{modules.map(([id, label]) => <label key={id}><input type='checkbox' checked={Boolean(draft.role === 'owner' || (draft.permissions?.[id] && draft.permissions[id] !== 'none'))} onChange={() => toggleModule(id)}/><span>{label}</span></label>)}</fieldset>{message && <p className='account-error' role='alert'>{message}</p>}<div className='modal-actions'><button className={controlClass('secondary')} type='button' onClick={closeAccountForm}>Cancel</button><button disabled={managing} className={controlClass('primary')}><Plus/>{managing ? "Creating…" : "Create account"}</button></div></form></div>, document.body)}
    {deactivating && <form ref={deactivationRef} className="planning-panel" aria-label="Confirm account deactivation" onSubmit={event => { event.preventDefault(); void deactivate(deactivating); }}><h2>Deactivate {deactivating.display_name}?</h2><p>Their active sessions will be signed out. Work history is retained.</p><label>Your current password<input type="password" autoComplete="current-password" required value={managementPassword} onChange={event => setManagementPassword(event.target.value)}/></label><button disabled={managing || !serviceAvailable}>{managing ? "Deactivating…" : "Confirm deactivation"}</button><button type="button" disabled={managing} onClick={() => { setDeactivating(null); setManagementPassword(""); }}>Cancel</button></form>}
    {account?.role === "owner" && <OwnerRecoveryKey key={account.id} available={serviceAvailable} />}
    {account && <AccountSecurity account={account} accounts={accounts} available={serviceAvailable} refreshed={() => loadUsers(account)} />}
    {account && <MembershipManagement account={account} accounts={accounts} serviceAvailable={serviceAvailable}/>}
  </div>;
}
