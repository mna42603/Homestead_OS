
import { useEffect, useMemo, useState } from "react";
import { KeyRound, LockKeyhole, Plus, ShieldCheck, Trash2, UserRound, UsersRound } from "lucide-react";
import {
  bootstrapOwner,
  bootstrapStatus,
  createAccount,
  currentAccount,
  deactivateAccount,
  listAccounts,
  loadSessionAccount,
  login,
  logout,
  type AccountRole,
  type CreateAccount,
  type PermissionLevel,
  type UserAccount,
} from "./userAccounts";
import "./userAccounts.css";
import { MembershipManagement } from "./MembershipManagement";

const roles: Array<{ id: AccountRole; label: string; detail: string }> = [
  { id: "parent", label: "Parent", detail: "Manages family, work, and most setup areas." },
  { id: "child", label: "Child", detail: "Sees family missions, calendar, progress, and approved modules." },
  { id: "employee", label: "Employee", detail: "Receives assigned work and permitted farm modules." },
  { id: "volunteer", label: "Volunteer", detail: "Receives limited assigned work without family competition." },
];

const modules = [
  ["tasks", "Tasks"],
  ["calendar", "Calendar"],
  ["livestock", "Livestock"],
  ["poultry", "Poultry"],
  ["garden", "Garden"],
  ["property", "Property"],
  ["land", "Land management"],
  ["weather", "Weather"],
] as const;

const blankAccount = (): CreateAccount => ({
  username: "",
  display_name: "",
  password: "",
  role: "child",
  birth_date: "",
  sex: "",
  color: "#6c8c67",
  permissions: { tasks: "participate", calendar: "participate" },
});

export function UserAccountsPage() {
  const [mode, setMode] = useState<"loading" | "offline" | "bootstrap" | "login" | "ready">("loading");
  const [account, setAccount] = useState<UserAccount | null>(loadSessionAccount);
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [owner, setOwner] = useState<CreateAccount>({ ...blankAccount(), role: "owner", permissions: { "*": "manage" } });
  const [draft, setDraft] = useState<CreateAccount>(blankAccount);
  const [adding, setAdding] = useState(false);
  const [credentials, setCredentials] = useState({ username: "", password: "" });
  const [message, setMessage] = useState("");
  const isAdmin = account?.role === "owner" || account?.role === "parent";

  async function loadUsers(signedIn: UserAccount) {
    setAccount(signedIn);
    if (signedIn.role === "owner" || signedIn.role === "parent") setAccounts(await listAccounts());
    else setAccounts([signedIn]);
    setMode("ready");
  }

  useEffect(() => {
    void (async () => {
      try {
        const status = await bootstrapStatus();
        if (status.needs_owner) {
          setMode("bootstrap");
          return;
        }
        if (!loadSessionAccount()) {
          setMode("login");
          return;
        }
        await loadUsers(await currentAccount());
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "The account service is not available.");
        setMode("offline");
      }
    })();
  }, []);

  async function createOwner(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await loadUsers(await bootstrapOwner(owner));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Owner account could not be created.");
    }
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await loadUsers(await login(credentials.username, credentials.password));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign in failed.");
    }
  }

  async function addUser(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await createAccount(draft);
      setAccounts(await listAccounts());
      setDraft(blankAccount());
      setAdding(false);
      setMessage("Account created. This person can sign in from an approved local or VPN-connected device.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account could not be created.");
    }
  }

  async function deactivate(user: UserAccount) {
    if (!window.confirm("Deactivate " + user.display_name + "? Their active sessions will be signed out.")) return;
    try {
      await deactivateAccount(user.id);
      setAccounts(await listAccounts());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account could not be deactivated.");
    }
  }

  function setRole(role: AccountRole) {
    const level: PermissionLevel = role === "parent" ? "manage" : "participate";
    const defaults: Record<string, PermissionLevel> =
      role === "parent"
        ? Object.fromEntries(modules.map(([id]) => [id, "manage" as PermissionLevel]))
        : { tasks: level, calendar: level };
    setDraft((current) => ({ ...current, role, permissions: defaults }));
  }

  function toggleModule(id: string) {
    setDraft((current) => {
      const permissions = { ...(current.permissions ?? {}) };
      if (permissions[id] && permissions[id] !== "none") delete permissions[id];
      else permissions[id] = current.role === "parent" ? "manage" : "participate";
      return { ...current, permissions };
    });
  }

  const activeCount = useMemo(() => accounts.filter((item) => item.active).length, [accounts]);

  if (mode === "loading") return <div className="account-state"><UsersRound/><h2>Loading household accounts…</h2></div>;

  if (mode === "offline") return <div className="account-state warning"><LockKeyhole/><h2>Start the local account service</h2><p>{message}</p><code>cargo run -p core-api</code><small>Accounts and passwords are intentionally unavailable without the encrypted local database service.</small></div>;

  if (mode === "bootstrap") return <form className="account-auth-card" onSubmit={createOwner}><ShieldCheck/><span className="eyebrow">First account</span><h2>Create the homestead owner</h2><p>This account controls setup, users, permissions, and recovery. Use a unique password with at least 10 characters.</p><label>Your name<input value={owner.display_name} onChange={(event)=>setOwner((current)=>({...current,display_name:event.target.value}))} required/></label><label>Username<input autoComplete="username" value={owner.username} onChange={(event)=>setOwner((current)=>({...current,username:event.target.value}))} required/></label><label>Password<input type="password" autoComplete="new-password" minLength={10} value={owner.password} onChange={(event)=>setOwner((current)=>({...current,password:event.target.value}))} required/></label>{message&&<p className="account-error">{message}</p>}<button className="primary"><KeyRound/>Create owner account</button></form>;

  if (mode === "login") return <form className="account-auth-card" onSubmit={signIn}><LockKeyhole/><span className="eyebrow">Protected setup</span><h2>Sign in to manage users</h2><label>Username<input autoComplete="username" value={credentials.username} onChange={(event)=>setCredentials((current)=>({...current,username:event.target.value}))} required/></label><label>Password<input type="password" autoComplete="current-password" value={credentials.password} onChange={(event)=>setCredentials((current)=>({...current,password:event.target.value}))} required/></label>{message&&<p className="account-error">{message}</p>}<button className="primary"><KeyRound/>Sign in</button></form>;

  return <div className="users-page">
    <section className="users-summary"><div><span className="eyebrow">People & access</span><h2>{activeCount} active accounts</h2><p>Each person signs in separately. Permissions determine which work and modules they can use.</p></div><div className="signed-in"><span style={{background:account?.color}}>{account?.display_name.slice(0,1).toUpperCase()}</span><div><b>{account?.display_name}</b><small>Signed in as {account?.role}</small></div><button onClick={()=>void logout().then(()=>{setAccount(null);setMode("login")})}>Sign out</button></div></section>
    {message&&<p className="account-message">{message}</p>}
    {isAdmin&&<div className="users-actions"><button className="primary" onClick={()=>setAdding(true)}><Plus/>Add account</button></div>}
    <div className="user-card-grid">{accounts.map((user)=><article className={user.active?"user-card":"user-card inactive"} key={user.id}><span className="user-avatar" style={{background:user.color}}>{user.display_name.slice(0,1).toUpperCase()}</span><div><h3>{user.display_name}</h3><p>@{user.username}</p><small>{user.role}{user.birth_date?" · born "+user.birth_date:""}</small></div><div className="permission-pills">{Object.entries(user.permissions).slice(0,5).map(([id,level])=><i key={id}>{id==="*"?"All areas":id} · {level}</i>)}</div>{isAdmin&&user.id!==account?.id&&user.active&&<button className="deactivate-user" aria-label={"Deactivate "+user.display_name} onClick={()=>void deactivate(user)}><Trash2/></button>}</article>)}</div>
    {adding&&<div className="modal-backdrop" onMouseDown={()=>setAdding(false)}><form className="modal account-modal" onSubmit={addUser} onMouseDown={(event)=>event.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setAdding(false)}>×</button><UserRound/><span className="eyebrow">New account</span><h2>Add a person</h2><div className="role-options">{roles.map((role)=><button type="button" className={draft.role===role.id?"selected":""} onClick={()=>setRole(role.id)} key={role.id}><b>{role.label}</b><small>{role.detail}</small></button>)}</div><div className="account-form-grid"><label>Display name<input value={draft.display_name} onChange={(event)=>setDraft((current)=>({...current,display_name:event.target.value}))} required/></label><label>Username<input autoComplete="off" value={draft.username} onChange={(event)=>setDraft((current)=>({...current,username:event.target.value}))} required/></label><label>Temporary password<input type="password" autoComplete="new-password" minLength={10} value={draft.password} onChange={(event)=>setDraft((current)=>({...current,password:event.target.value}))} required/></label><label>Birth date<input type="date" value={draft.birth_date} onChange={(event)=>setDraft((current)=>({...current,birth_date:event.target.value}))}/></label><label>Sex (optional)<select value={draft.sex} onChange={(event)=>setDraft((current)=>({...current,sex:event.target.value}))}><option value="">Not recorded</option><option value="female">Female</option><option value="male">Male</option><option value="intersex">Intersex</option><option value="prefer-not">Prefer not to say</option></select></label><label>Calendar color<input type="color" value={draft.color} onChange={(event)=>setDraft((current)=>({...current,color:event.target.value}))}/></label></div><fieldset className="module-permissions"><legend>Allowed areas</legend><p>Age and safety checks will further limit child task assignments. Sex is not used to stereotype work.</p>{modules.map(([id,label])=><label key={id}><input type="checkbox" checked={Boolean(draft.permissions?.[id]&&draft.permissions[id]!=="none")} onChange={()=>toggleModule(id)}/><span>{label}</span></label>)}</fieldset>{message&&<p className="account-error">{message}</p>}<div className="modal-actions"><button type="button" onClick={()=>setAdding(false)}>Cancel</button><button className="primary"><Plus/>Create account</button></div></form></div>}
    {account && <MembershipManagement account={account} accounts={accounts} />}
  </div>;
}
