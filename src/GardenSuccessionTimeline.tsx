import { AlertTriangle, ArrowRight, CalendarRange, Leaf } from "lucide-react";
import { agricultureRegistry } from "./agricultureConfig";
import { buildPlantingAreaChain } from "./gardenSuccession";
import type { GardenPlan } from "./gardenRecords";
import "./gardenSuccession.css";

const date = (value: string | null) => value ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`)) : "Date not set";
const name = (plan: GardenPlan) => agricultureRegistry.cropById.get(plan.cropId)?.name ?? agricultureRegistry.coverCropById.get(plan.cropId)?.name ?? plan.cropId;

export function GardenSuccessionTimeline({ plans }: { plans: GardenPlan[] }) {
  const chain = buildPlantingAreaChain(plans.filter((plan) => !["declined", "cancelled"].includes(plan.status)));
  if (chain.length < 2) return null;
  return <details className="succession-timeline">
    <summary><CalendarRange /><span><b>Planting-area timeline</b><small>Optional view of occupancy, gaps, overlaps, and linked next plantings.</small></span><em>{chain.length} plans</em></summary>
    <div className="succession-scroll">
    <p className="succession-scroll-cue">Scroll sideways to see every planting in this chain.</p>
    <div className="succession-chain" role="list" aria-label="Chronological planting-area plan chain">
      {chain.map((segment, index) => <div className="succession-segment" role="listitem" key={segment.plan.id}>
        {index > 0 && <div className={`chain-relation ${segment.relationToPrevious}`}><ArrowRight />{segment.relationToPrevious === "gap" ? `${segment.intervalDays} open day${segment.intervalDays === 1 ? "" : "s"}` : segment.relationToPrevious === "overlap" ? <><AlertTriangle />{Math.abs(segment.intervalDays ?? 0)}-day overlap</> : segment.relationToPrevious === "touching" ? "Same-day handoff" : "Interval unknown"}</div>}
        <article><Leaf /><div><b>{name(segment.plan)}</b><small>{segment.plan.placementRelationship ?? "primary"} · {segment.plan.status}</small><span>{date(segment.start)} → {date(segment.end)}</span></div>{segment.plan.coverCropLifecycle && <ul>{segment.plan.coverCropLifecycle.soilHealthGoals.map((goal) => <li key={goal}>{goal.replaceAll("-", " ")}</li>)}</ul>}</article>
      </div>)}
    </div>
    </div>
    <p>Exact date fields remain authoritative. Open a plan to review or change it; no plan moves from this view.</p>
  </details>;
}
