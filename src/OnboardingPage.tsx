import { useEffect, useState } from "react";
import { Check, ImageUp, MapPinned, Save, UsersRound } from "lucide-react";
import { loadHomesteadProfile, saveHomesteadProfile, type HomesteadProfile } from "./homesteadProfile";
import { applyOnboardingModules, createQuickAddParticipants, loadLocationSetup, loadOnboardingProgress, ONBOARDING_STEPS, saveLocationSetup, saveOnboardingProgress, type AcreageChoice, type OnboardingModule, type OnboardingStep, type QuickAddCategory } from "./onboardingFlow";
import "./onboarding.css";

type QuickAdd = { displayName: string; category: QuickAddCategory };
const modules: Array<{ id: OnboardingModule; title: string; detail: string }> = [
  { id: "garden", title: "Garden", detail: "Growing areas, plans, and harvests." },
  { id: "livestock", title: "Livestock", detail: "Animals, groups, care, and housing." },
  { id: "property", title: "Property & equipment", detail: "Assets, maintenance, and land context." },
];

export function OnboardingPage() {
  const [profile, setProfile] = useState(loadHomesteadProfile);
  const [progress, setProgress] = useState(loadOnboardingProgress);
  const [ownerName, setOwnerName] = useState(() => profile.name.trim() ? "Owner" : "");
  const [quickAdds, setQuickAdds] = useState<QuickAdd[]>([]);
  const [location, setLocation] = useState(loadLocationSetup);
  const [selected, setSelected] = useState<OnboardingModule[]>([]);
  const [message, setMessage] = useState("");
  const step = progress.currentStep as OnboardingStep;
  useEffect(() => { window.dispatchEvent(new CustomEvent("hearthland-theme-preview", { detail: profile })); }, [profile]);
  function update<K extends keyof HomesteadProfile>(key: K, value: HomesteadProfile[K]) { setProfile(current => ({ ...current, [key]: value })); }
  function persist(next: OnboardingStep, completeCurrent = true) {
    const completed = progress.completed.map((value, index) => value || (completeCurrent && index === step));
    const saved = saveOnboardingProgress({ version: progress.version, completed, currentStep: next });
    setProgress(saved); window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function continueStep() {
    setMessage("");
    if (step === 0) {
      if (!profile.name.trim()) { setMessage("A homestead name is required."); return; }
      if (!ownerName.trim()) { setMessage("The first owner’s display name is required."); return; }
      createQuickAddParticipants([{ displayName: ownerName, category: "household" }, ...quickAdds], localStorage);
      setProfile(saveHomesteadProfile(profile)); persist(1); return;
    }
    if (step === 1) {
      saveLocationSetup(location); setProfile(saveHomesteadProfile({ ...profile, postalCode: location.postalCode, address: location.address, propertyAcres: location.acreageChoice === "known" ? location.acreage : null })); persist(2); return;
    }
    if (!selected.length) { setMessage("Choose at least one available module."); return; }
    setProfile(saveHomesteadProfile({ ...profile, interests: selected })); applyOnboardingModules(selected); const done = saveOnboardingProgress({ version: progress.version, completed: [true, true, true], currentStep: 2 }); setProgress(done); window.location.hash = "overview";
  }
  const chooseLogo = (file?: File) => { if (!file) return; if (!file.type.startsWith("image/") || file.size > 2_000_000) { setMessage("Use an image logo smaller than 2 MB."); return; } const reader = new FileReader(); reader.onload = () => update("logoDataUrl", String(reader.result)); reader.readAsDataURL(file); };
  return <main className="onboarding-page">
    <section className="page-title"><div><span className="eyebrow">First-time setup</span><h1>Set up your homestead</h1><p>Three short steps. You can pause and continue later without losing progress.</p></div></section>
    <nav className="onboarding-steps" aria-label="Onboarding steps">{ONBOARDING_STEPS.map((label, index) => <button type="button" className={step === index ? "active" : ""} aria-current={step === index ? "step" : undefined} disabled={index > step} onClick={() => persist(index as OnboardingStep, false)} key={label}><span>Step {index + 1}</span><b>{label}</b></button>)}</nav>
    {step === 0 && <section className="setup-card"><div className="setup-card-title"><UsersRound/><div><h2>Farm, logo, and users</h2><p>Your farm name and logo appear in the header, reports, and exports. Add people later in Users & Access.</p></div></div><div className="setup-fields"><label>Farm or homestead name<input required autoFocus value={profile.name} onChange={event => update("name", event.target.value)} maxLength={100}/></label><label>First owner’s display name<input required value={ownerName} onChange={event => setOwnerName(event.target.value)} maxLength={100}/></label><label className="wide">Logo (optional)<input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={event => chooseLogo(event.target.files?.[0])}/><small>{profile.logoDataUrl ? "Logo ready. You can replace it here or remove it later in Settings." : "A letter placeholder is used until you upload a logo."}</small></label></div><div className="setup-fields">{quickAdds.map((person, index) => <label key={index}>Optional person<input value={person.displayName} onChange={event => setQuickAdds(items => items.map((item, i) => i === index ? { ...item, displayName: event.target.value } : item))}/><select value={person.category} onChange={event => setQuickAdds(items => items.map((item, i) => i === index ? { ...item, category: event.target.value as QuickAddCategory } : item))}><option value="household">Household member</option><option value="dependent">Dependent</option><option value="worker">Worker/helper</option></select></label>)}<button type="button" onClick={() => setQuickAdds(items => [...items, { displayName: "", category: "household" }])}>Add a person later-ready</button></div></section>}
    {step === 1 && <section className="setup-card"><div className="setup-card-title"><MapPinned/><div><h2>Location and acreage</h2><p>Both are optional. ZIP gives broad regional guidance; a full address improves local guidance and mapping but is not a legal boundary or survey.</p></div></div><div className="setup-fields"><label>ZIP or postal code<input value={location.postalCode} onChange={event => setLocation(current => ({ ...current, postalCode: event.target.value }))} maxLength={16}/><small>Supports broad climate, frost, and weather guidance. Rural precision may be reduced.</small></label><label className="wide">Full street address (optional)<input value={location.address} onChange={event => setLocation(current => ({ ...current, address: event.target.value }))} maxLength={200}/><small>Stored locally unless you later explicitly enable a provider that needs it.</small></label><label>Total acreage<select value={location.acreageChoice} onChange={event => setLocation(current => ({ ...current, acreageChoice: event.target.value as AcreageChoice }))}><option value="known">I know it</option><option value="unknown">I do not know yet</option><option value="not-applicable">Not applicable</option></select></label>{location.acreageChoice === "known" && <label>Acres<input type="number" min="0.01" value={location.acreage ?? ""} onChange={event => setLocation(current => ({ ...current, acreage: event.target.value ? Number(event.target.value) : null }))}/><small>Used for scale, workload, land-use, and capacity planning—not to create any map records.</small></label>}</div></section>}
    {step === 2 && <section className="setup-card"><div className="setup-card-title"><Check/><div><h2>Choose the modules you want now</h2><p>You can enable or disable modules later. Choosing one does not open detailed configuration during setup.</p></div></div><div className="interest-grid">{modules.map(module => { const active = selected.includes(module.id); return <button type="button" className={active ? "interest-choice selected" : "interest-choice"} onClick={() => setSelected(current => active ? current.filter(id => id !== module.id) : [...current, module.id])} key={module.id}><div><b>{module.title}</b><small>{module.detail}</small></div>{active && <Check/>}</button>; })}</div></section>}
    {message && <p className="form-error" role="alert">{message}</p>}
    <div className="setup-save"><button type="button" disabled={step === 0} onClick={() => persist((step - 1) as OnboardingStep, false)}>Back</button><div><button type="button" onClick={() => { saveOnboardingProgress({ ...progress, currentStep: step }); window.location.hash = "overview"; }}>Set up later</button><button className="primary" type="button" onClick={continueStep}>{step === 2 ? <><Save/>Finish setup</> : "Continue"}</button></div></div>
  </main>;
}

