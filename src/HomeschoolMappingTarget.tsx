import { useEffect, useState } from "react";
import { loadResourceLibrary } from "./homeschoolResources";
import { loadResourcePlans } from "./homeschoolResourcePlans";
import { loadHomeschoolPlanning } from "./homeschoolPlanning";
import { visibleHomeschoolRecords } from "./homeschoolRecords";
import type { HomeschoolActor } from "./homeschoolProfiles";
import type { CompetencyMapping } from "./homeschoolCompetencies";

export function HomeschoolMappingTarget({ actor }: { actor: HomeschoolActor }) {
  const [type, setType] = useState<CompetencyMapping["targetType"]>("resource");
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => refresh(value => value + 1);
    const events = ["hearthland-homeschool-resources-change", "hearthland-homeschool-plans-change", "hearthland-homeschool-planning-change", "hearthland-homeschool-records-change"];
    events.forEach(event => window.addEventListener(event, update));
    return () => events.forEach(event => window.removeEventListener(event, update));
  }, []);
  const choices = type === "resource" ? Object.values(loadResourceLibrary().resources).map(item => ({ id: item.id, label: item.title }))
    : type === "resource-item" ? Object.values(loadResourcePlans().items).map(item => ({ id: item.id, label: item.title }))
    : type === "course" ? Object.values(loadHomeschoolPlanning().courses).map(item => ({ id: item.id, label: item.title }))
    : type === "record" ? Object.values(visibleHomeschoolRecords(actor).records).map(item => ({ id: item.id, label: `${item.occurredOn} · ${item.model}: ${item.value}` }))
    : type === "evidence" ? Object.values(visibleHomeschoolRecords(actor).evidence).map(item => ({ id: item.id, label: item.label })) : [];
  return <>
    <label>Maps to<select name="type" value={type} onChange={event => setType(event.target.value as CompetencyMapping["targetType"])}>
      <option value="resource">Resource</option><option value="resource-item">Resource item</option><option value="course">Course</option><option value="record">Progress record</option><option value="evidence">Evidence</option><option value="assessment">Assessment</option>
    </select></label>
    {type === "assessment" ? <label>Assessment reference<input name="target" required /></label> : <label>Target<select name="target" key={type} required defaultValue=""><option value="" disabled>Choose an item</option>{choices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>{choices.length === 0 && <small>No matching items yet. Create one before adding this mapping.</small>}</label>}
  </>;
}