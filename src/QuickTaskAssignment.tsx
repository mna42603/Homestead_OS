import { useEffect, useState } from "react";
import { visibleParticipants, type Participant } from "./participants";

export function QuickTaskAssignment({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const [members, setMembers] = useState<Participant[]>([]);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    void visibleParticipants().then(result => { if (active) { setMembers(result.members); setAvailable(result.available); } });
    return () => { active = false; };
  }, []);
  return <label>Assigned to<select value={value[0] ?? ""} disabled={!available} onChange={event => onChange(event.target.value ? [event.target.value] : [])}><option value="">Unassigned</option>{members.filter(person=>person.active).map(person=><option key={person.id} value={person.id}>{person.displayName}</option>)}</select>{!available&&<small>Loading people, or the account service is unavailable. You can leave this task unassigned.</small>}</label>;
}
