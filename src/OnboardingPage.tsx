import { FormEvent, useEffect, useRef, useState } from "react";
import { BriefcaseBusiness, Check, CloudSun, GraduationCap, ImageUp, Leaf, MapPinned, PawPrint, Save, Tractor, UsersRound } from "lucide-react";
import { loadHomesteadProfile, saveHomesteadProfile, type HomesteadProfile } from "./homesteadProfile";
import { getIdentityParticipant } from "./identityModel";
import { applyOnboardingModules, ensureOnboardingIdentity, fullLocationAddress, loadLocationSetup, loadOnboardingProgress, ONBOARDING_STEPS, saveLocationSetup, saveOnboardingProgress, type AcreageChoice, type OnboardingModule, type OnboardingStep, type QuickAddCategory } from "./onboardingFlow";
import { controlClass } from "./controlSystem";
import "./onboarding.css";

type QuickAdd = { displayName: string; category: QuickAddCategory };
type FieldErrors = Partial<Record<"farmName" | "ownerName" | "modules", string>>;
const modules: Array<{ id: OnboardingModule; title: string; detail: string; icon: typeof Leaf }> = [
  { id: "garden", title: "Garden", detail: "Growing areas, plans, and harvests.", icon: Leaf },
  { id: "livestock", title: "Livestock", detail: "Animals, groups, care, and housing.", icon: PawPrint },
  { id: "property", title: "Property & equipment", detail: "Assets, maintenance, and land context.", icon: Tractor },
  { id: "weather", title: "Weather", detail: "Regional weather, frost, and planning guidance.", icon: CloudSun },
];
const comingSoonModules = [
  { title: "Farm business", detail: "Sales, expenses, and production records are planned for a future release.", icon: BriefcaseBusiness },
  { title: "Homeschool", detail: "Learning plans and activities are planned for a future release.", icon: GraduationCap },
] as const;
const stateOptions = [
  ["AL", "Alabama"], ["DC", "District of Columbia"], ["AS", "American Samoa"], ["GU", "Guam"], ["MP", "Northern Mariana Islands"], ["PR", "Puerto Rico"], ["VI", "U.S. Virgin Islands"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"], ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
] as const;

export function OnboardingPage() {
  const [profile, setProfile] = useState(loadHomesteadProfile);
  const [progress, setProgress] = useState(loadOnboardingProgress);
  const [ownerName, setOwnerName] = useState(() => {
    const stored = loadOnboardingProgress();
    try { return stored.ownerParticipantId ? getIdentityParticipant(stored.ownerParticipantId).displayName : profile.name.trim() ? "Owner" : ""; } catch { return profile.name.trim() ? "Owner" : ""; }
  });
  const [quickAdds, setQuickAdds] = useState<QuickAdd[]>([]);
  const [location, setLocation] = useState(loadLocationSetup);
  const [selected, setSelected] = useState<OnboardingModule[]>(() => profile.interests.filter((id): id is OnboardingModule => modules.some((module) => module.id === id)));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);
  const step = progress.currentStep as OnboardingStep;

  useEffect(() => { window.dispatchEvent(new CustomEvent("hearthland-theme-preview", { detail: profile })); }, [profile]);
  function update<K extends keyof HomesteadProfile>(key: K, value: HomesteadProfile[K]) { setProfile((current) => ({ ...current, [key]: value })); }
  function persist(next: OnboardingStep, completeCurrent = true, source = progress) {
    const completed = source.completed.map((value, index) => value || (completeCurrent && index === step));
    const saved = saveOnboardingProgress({ ...source, completed, currentStep: next });
    setProgress(saved);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function validationErrors(): FieldErrors {
    if (step === 0) return {
      farmName: profile.name.trim() ? undefined : "Enter a farm or homestead name.",
      ownerName: ownerName.trim() ? undefined : "Enter the first owner’s display name.",
    };
    if (step === 2 && !selected.length) return { modules: "Choose at least one available module." };
    return {};
  }
  async function continueStep(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (submitLock.current) return;
    const nextErrors = validationErrors();
    setErrors(nextErrors);
    setMessage("");
    if (Object.values(nextErrors).some(Boolean)) return;
    submitLock.current = true;
    setSaving(true);
    try {
      await Promise.resolve();
      if (step === 0) {
        const identity = ensureOnboardingIdentity({ ownerName, quickAdds, progress }, localStorage);
        const savedProfile = saveHomesteadProfile(profile);
        setProfile(savedProfile);
        persist(1, true, identity.progress);
        return;
      }
      if (step === 1) {
        saveLocationSetup(location);
        const savedProfile = saveHomesteadProfile({ ...profile, postalCode: location.postalCode, address: fullLocationAddress(location), propertyAcres: location.acreageChoice === "known" && (location.acreage ?? 0) > 0 ? location.acreage : null });
        setProfile(savedProfile);
        persist(2);
        return;
      }
      const savedProfile = saveHomesteadProfile({ ...profile, interests: selected });
      applyOnboardingModules(selected);
      setProfile(savedProfile);
      const done = saveOnboardingProgress({ ...progress, completed: [true, true, true], currentStep: 2 });
      setProgress(done);
      window.location.hash = "overview";
    } catch (error) {
      setMessage(error instanceof Error && error.message ? `We couldn’t save this step. ${error.message} Review the information and try again.` : "We couldn’t save this step. Your information is still here; try again.");
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }
  const chooseLogo = (file?: File) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2_000_000) { setMessage("Use a PNG, JPEG, or WebP logo smaller than 2 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => update("logoDataUrl", String(reader.result));
    reader.readAsDataURL(file);
  };
  const disabled = saving;
  return <main className="onboarding-page">
    <section className="page-title"><div><span className="eyebrow">First-time setup</span><h1>Set up your homestead</h1><p>Three short steps. You can pause and continue later without losing progress.</p></div></section>
    <nav className="onboarding-steps" aria-label="Onboarding steps">{ONBOARDING_STEPS.map((label, index) => <button type="button" className={step === index ? "active" : ""} aria-current={step === index ? "step" : undefined} disabled={disabled || index > step} onClick={() => persist(index as OnboardingStep, false)} key={label}><span>Step {index + 1}</span><b>{label}</b></button>)}</nav>
    <form onSubmit={continueStep} noValidate>
      {step === 0 && <section className="setup-card"><div className="setup-card-title"><UsersRound/><div><h2>Farm, logo, and users</h2><p>Your farm name and logo appear in the header, reports, and exports. Add people later in Users & Access.</p></div></div><div className="setup-fields"><label>Farm or homestead name<input required autoFocus value={profile.name} onChange={(event) => update("name", event.target.value)} maxLength={100} aria-invalid={Boolean(errors.farmName)} aria-describedby={errors.farmName ? "farm-name-error" : undefined}/>{errors.farmName && <small className="field-error" id="farm-name-error">{errors.farmName}</small>}</label><label>First owner’s display name<input required value={ownerName} onChange={(event) => setOwnerName(event.target.value)} maxLength={100} aria-invalid={Boolean(errors.ownerName)} aria-describedby={errors.ownerName ? "owner-name-error" : undefined}/>{errors.ownerName && <small className="field-error" id="owner-name-error">{errors.ownerName}</small>}</label><label className="wide">Logo (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => chooseLogo(event.target.files?.[0])}/>{profile.logoDataUrl && <img className="onboarding-logo-preview" src={profile.logoDataUrl} alt="Logo preview"/>}<small>{profile.logoDataUrl ? "Logo ready. You can replace or remove it before continuing." : "A letter placeholder is used until you upload a logo."}</small>{profile.logoDataUrl && <button type="button" onClick={() => update("logoDataUrl", "")}>Remove logo</button>}</label></div><div className="setup-fields">{quickAdds.map((person, index) => <label key={`${person.category}-${index}`}>Optional person<input value={person.displayName} onChange={(event) => setQuickAdds((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, displayName: event.target.value } : item))}/><select value={person.category} onChange={(event) => setQuickAdds((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, category: event.target.value as QuickAddCategory } : item))}><option value="household">Household member</option><option value="dependent">Dependent</option><option value="worker">Worker/helper</option></select></label>)}<button type="button" disabled={disabled} onClick={() => setQuickAdds((items) => [...items, { displayName: "", category: "household" }])}>Add a person</button></div></section>}      {step === 1 && <section className="setup-card"><div className="setup-card-title"><MapPinned/><div><h2>Location and acreage</h2><p>All location fields are optional. Weather, frost, growing-zone, and regional guidance require at least a ZIP or postal code; without one, only those capabilities stay unavailable. Add street, city, state, ZIP, and general acreage when you want Farm Map context.</p></div></div><div className="setup-fields"><label>Street (optional)<input value={location.street} onChange={(event) => setLocation((current) => ({ ...current, street: event.target.value }))} maxLength={120}/></label><label>City (optional)<input value={location.city} onChange={(event) => setLocation((current) => ({ ...current, city: event.target.value }))} maxLength={80}/></label><label>State (optional)<select value={location.state} onChange={(event) => setLocation((current) => ({ ...current, state: event.target.value }))}><option value="">Choose a state</option>{stateOptions.map(([code, name]) => <option value={code} key={code}>{name}</option>)}</select></label><label>ZIP or postal code (optional)<input inputMode="numeric" value={location.postalCode} onChange={(event) => setLocation((current) => ({ ...current, postalCode: event.target.value }))} maxLength={16}/><small>ZIP appears once and enables approximate regional weather, frost, and growing-zone guidance.</small></label><label>Total acreage (optional)<select value={location.acreageChoice} onChange={(event) => setLocation((current) => ({ ...current, acreageChoice: event.target.value as AcreageChoice }))}><option value="known">I know it</option><option value="unknown">I do not know yet</option><option value="not-applicable">Not applicable</option></select></label>{location.acreageChoice === "known" && <label>Acres<input type="number" min="0.01" value={location.acreage ?? ""} onChange={(event) => setLocation((current) => ({ ...current, acreage: event.target.value ? Number(event.target.value) : null }))}/><small>General acreage is enough for Farm Map context; it does not create parcel boundaries or legal geometry.</small></label>}</div><p className="setup-location-disclosure">Your address is stored locally. ZIP-only setup remains regional; a complete street, city, state, ZIP, and acreage lets Farm Map explain and prepare fuller context. You can add or correct every field later in Settings.</p></section>}
      {step === 2 && <section className="setup-card"><div className="setup-card-title"><Check/><div><h2>What do you want to do with your property and family?</h2><p>Select ready modules now. Detailed configuration stays inside each module, and you can enable or disable modules later.</p></div></div><div className="interest-grid" aria-describedby={errors.modules ? "modules-error" : undefined}>{modules.map((module) => { const active = selected.includes(module.id); const Icon = module.icon; return <button type="button" className={active ? "interest-choice selected" : "interest-choice"} aria-pressed={active} disabled={disabled} onClick={() => setSelected((current) => active ? current.filter((id) => id !== module.id) : [...current, module.id])} key={module.id}><Icon aria-hidden="true"/><div><b>{module.title}</b><small>{module.detail}</small></div>{active && <Check/>}</button>; })}{comingSoonModules.map((module) => { const Icon = module.icon; return <button type="button" className="interest-choice coming-soon" aria-disabled="true" disabled key={module.title}><Icon aria-hidden="true"/><div><b>{module.title}</b><small>{module.detail}</small></div><em>Coming soon</em></button>; })}</div>{errors.modules && <p className="field-error" id="modules-error">{errors.modules}</p>}</section>}
      {message && <p className="form-error" role="alert">{message}</p>}
      <div className="setup-save"><button className={controlClass("neutral")} type="button" disabled={disabled || step === 0} onClick={() => persist((step - 1) as OnboardingStep, false)}>Back</button><div><button className={controlClass("secondary")} type="button" disabled={disabled} onClick={() => { saveOnboardingProgress({ ...progress, currentStep: step }); window.location.hash = "overview"; }}>Set up later</button><button className={controlClass("primary")} type="submit" disabled={disabled} aria-busy={saving}>{saving ? "Saving…" : step === 2 ? <><Save/>Finish setup</> : "Continue"}</button></div></div>
    </form>
  </main>;
}