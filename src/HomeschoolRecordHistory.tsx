import { learnerDisplayName } from "./homeschoolLabels";
import type { HomeschoolRecordsDocument } from "./homeschoolRecords";

export function HomeschoolRecordHistory({ records }: { records: HomeschoolRecordsDocument }) {
  return <div className="homeschool-resource-list" aria-label="Saved learning records">
    {Object.values(records.records).map(item => <article key={item.id}><div><b>{item.model}: {item.value}</b><small>{learnerDisplayName(item.learnerId)} · {item.occurredOn} · {item.confidence.replaceAll("-", " ")}</small>{item.correctsId && <small>Appended correction; original record retained.</small>}</div></article>)}
    {Object.values(records.attendance).map(item => <article key={item.id}><div><b>Attendance: {item.status.replaceAll("-", " ")}</b><small>{learnerDisplayName(item.learnerId)} · {item.date}</small>{item.note && <p>{item.note}</p>}</div></article>)}
    {Object.values(records.evidence).map(item => <article key={item.id}><div><b>Evidence: {item.label}</b><small>{learnerDisplayName(item.learnerId)} · {item.kind.replaceAll("-", " ")}</small><p>{item.reference}</p></div></article>)}
    {Object.values(records.portfolios).map(item => <article key={item.id}><div><b>Portfolio: {item.title}</b><small>{learnerDisplayName(item.learnerId)}</small>{item.narrative && <p>{item.narrative}</p>}</div></article>)}
  </div>;
}