import { useState } from "react";
import { ChevronRight, ClipboardCheck } from "lucide-react";
import type { GrowingArea } from "../growingAreaStorage";
import type { CoverCropGoal } from "../gardenDomain";
import { acceptCoverCropPlan, rankCoverCrops, type CoverCropPlan } from "../coverCropPlanner";
import { addGardenDays } from "../gardenScheduling";

const today = () => new Date().toISOString().slice(0, 10);

export function GardenCoverSection({ areas, onNotice }: { areas: GrowingArea[]; onNotice: (message: string) => void }) {
  const [goals, setGoals] = useState<CoverCropGoal[]>(["soil_cover", "weed_suppression"]);
  const [livestock, setLivestock] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [areaId, setAreaId] = useState(areas[0]?.id ?? "");
  const [plantingDate, setPlantingDate] = useState(today());
  const [followingDate, setFollowingDate] = useState(addGardenDays(today(), 90));
  const recommendations = rankCoverCrops(goals, livestock);
  const goalOptions: Array<{ id: CoverCropGoal; label: string }> = [
    { id: "soil_cover", label: "Soil cover" }, { id: "nitrogen_fixation", label: "Nitrogen fixation" },
    { id: "nitrogen_scavenging", label: "Nutrient scavenging" }, { id: "erosion_control", label: "Erosion control" },
    { id: "weed_suppression", label: "Weed suppression" }, { id: "biomass", label: "Biomass" },
    { id: "pollinator_forage", label: "Pollinator habitat" }, { id: "compaction_reduction", label: "Compaction reduction" },
  ];
  function accept() {
    const recommendation = recommendations.find(item => item.crop.id === selectedId) ?? recommendations[0];
    if (!recommendation || !areaId) return;
    const plan: CoverCropPlan = {
      id: crypto.randomUUID(), growingAreaId: areaId, coverCropId: recommendation.crop.id, goals,
      precedingHarvestDate: addGardenDays(plantingDate, -1), followingPlantingDate: followingDate,
      plantingDate, terminationDate: addGardenDays(followingDate, -21), minimumEstablishmentDays: 45,
      terminationMethod: recommendation.crop.termination_methods[0].split("_")[0], livestockUse: livestock, state: "accepted",
    };
    const result = acceptCoverCropPlan(plan);
    onNotice(`Cover-crop plan accepted with ${result.evaluation.warnings.length} review warning(s). Tasks were added.`);
  }
  return <div className="cover-layout">
    <section className="garden-control-panel">
      <span className="eyebrow">Soil-health goals</span><h2>Choose the job first</h2><p>Recommendations are ranked by what you need the cover crop to accomplish.</p>
      <div className="goal-grid">{goalOptions.map(goal => <label key={goal.id}><input type="checkbox" checked={goals.includes(goal.id)} onChange={event => setGoals(event.target.checked ? [...goals, goal.id] : goals.filter(id => id !== goal.id))} /><span>{goal.label}</span></label>)}</div>
      <label className="garden-check"><input type="checkbox" checked={livestock} onChange={event => setLivestock(event.target.checked)} /><span>May be grazed by livestock</span></label>
      <div className="garden-form-grid cover-fields"><label>Growing area<select value={areaId} onChange={event => setAreaId(event.target.value)}>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label><label>Planting date<input type="date" value={plantingDate} onChange={event => setPlantingDate(event.target.value)} /></label><label>Following crop date<input type="date" value={followingDate} onChange={event => setFollowingDate(event.target.value)} /></label></div>
    </section>
    <section className="garden-detail-panel cover-results">
      <div className="garden-panel-head"><div><h2>Recommended cover crops</h2><p>Representative records require regional review.</p></div></div>
      {recommendations.map(item => <button key={item.crop.id} className={selectedId === item.crop.id ? "selected" : ""} onClick={() => setSelectedId(item.crop.id)}><span className="cover-score">{item.score}</span><div><b>{item.crop.common_name}</b><small><i>{item.crop.taxon_scientific_name}</i> · {item.matchedGoals.length} goals matched</small><p>{item.crop.functional_groups.join(" · ").replaceAll("_", " ")}</p></div><ChevronRight /></button>)}
      <div className="cover-accept"><button className="primary" disabled={!areas.length || !recommendations.length} onClick={accept}><ClipboardCheck />Accept selected plan</button><small>Creates planting, scouting, and termination Tasks.</small></div>
    </section>
  </div>;
}
