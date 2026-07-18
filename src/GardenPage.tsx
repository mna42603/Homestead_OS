import { useState } from "react";
import { Activity, BookOpen, CalendarRange, Check, Leaf, Sprout } from "lucide-react";
import { deriveClimateProfile, saveClimateProfile, type ClimateProfile } from "./climateProfile";
import { loadGrowingAreas, saveGrowingAreas, type GrowingArea } from "./growingAreaStorage";
import { listCropHealthObservations, listCropPlans } from "./gardenStorage";
import { GardenAreasSection } from "./garden-ui/GardenAreasSection";
import { GardenPlansSection } from "./garden-ui/GardenPlansSection";
import { GardenCoverSection } from "./garden-ui/GardenCoverSection";
import { GardenHealthSection } from "./garden-ui/GardenHealthSection";
import { GardenCatalogSection } from "./garden-ui/GardenCatalogSection";
import "./garden.css";

type GardenTab = "areas" | "plans" | "cover" | "health" | "catalog";

export function GardenPage() {
  const [tab, setTab] = useState<GardenTab>("areas");
  const [areas, setAreas] = useState(loadGrowingAreas);
  const [climate, setClimate] = useState(deriveClimateProfile);
  const [plans, setPlans] = useState(listCropPlans);
  const [observations, setObservations] = useState(listCropHealthObservations);
  const [notice, setNotice] = useState("");

  function updateAreas(next: GrowingArea[]) { saveGrowingAreas(next); setAreas(next); }
  function updateClimate<K extends keyof ClimateProfile>(key: K, value: ClimateProfile[K]) {
    const next = { ...climate, [key]: value, overrides: { ...climate.overrides, [key]: value } };
    setClimate(next); saveClimateProfile(next);
  }
  const tabs = [
    { id: "areas" as const, label: "Growing areas", icon: Leaf },
    { id: "plans" as const, label: "Crop plans", icon: CalendarRange },
    { id: "cover" as const, label: "Cover crops", icon: Sprout },
    { id: "health" as const, label: "Crop health", icon: Activity },
    { id: "catalog" as const, label: "Catalog & sources", icon: BookOpen },
  ];

  return <div className="garden-page">
    <section className="page-title garden-page-title">
      <div><span className="eyebrow">Garden module</span><h1>Plan, grow, and protect</h1><p>Turn farm conditions and crop knowledge into explainable recommendations, then accept only the work you want on Tasks and Calendar.</p></div>
      <div className="garden-title-stat"><b>{plans.length}</b><span>active crop plans</span></div>
    </section>
    <nav className="garden-tabs" aria-label="Garden sections">{tabs.map(item => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => { setTab(item.id); setNotice(""); }}><item.icon />{item.label}</button>)}</nav>
    {notice && <div className="garden-notice"><Check />{notice}</div>}
    {tab === "areas" && <GardenAreasSection areas={areas} climate={climate} onAreas={updateAreas} onClimate={updateClimate} />}
    {tab === "plans" && <GardenPlansSection areas={areas} climate={climate} plans={plans} onChange={() => setPlans(listCropPlans())} onNotice={setNotice} />}
    {tab === "cover" && <GardenCoverSection areas={areas} onNotice={setNotice} />}
    {tab === "health" && <GardenHealthSection areas={areas} observations={observations} onChange={() => setObservations(listCropHealthObservations())} />}
    {tab === "catalog" && <GardenCatalogSection />}
  </div>;
}
