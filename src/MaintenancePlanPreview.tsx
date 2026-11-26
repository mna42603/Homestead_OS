import { useEffect, useRef, useState } from "react";

export function maintenancePlanSummary(data: FormData): string[] {
  const value = (key: string) => String(data.get(key) ?? "").trim();
  const interval = value("intervalType"), count = value("intervalValue");
  const units: Record<string, string> = { calendar: "days", hours: "engine hours", mileage: "miles", usage: "uses" };
  const timing = units[interval]
    ? count ? `Repeats every ${count} ${units[interval]}.` : "No repeat interval entered."
    : interval === "seasonal" ? "Uses a seasonal date."
    : interval === "inspection" ? "Inspection-only plan."
    : interval === "condition" ? "Work is triggered by a recorded condition." : "Work is scheduled manually.";
  const output = value("outputType");
  return [
    timing,
    value("nextDueDate") ? `Next due ${value("nextDueDate")}${value("dueTime") ? ` at ${value("dueTime")}` : ""}.` : "No next due date entered.",
    output === "both" ? "Creates actionable work and an informational Calendar event." : output === "informational" ? "Creates an informational Calendar event." : "Creates actionable work visible in Tasks and Calendar.",
    data.has("verificationRequired") ? "Completion needs verification before the plan advances." : "Completion does not require separate verification.",
  ];
}

export function MaintenancePlanPreview() {
  const ref = useRef<HTMLElement>(null);
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const refresh = () => setLines(maintenancePlanSummary(new FormData(form)));
    refresh(); form.addEventListener("input", refresh); form.addEventListener("change", refresh);
    return () => { form.removeEventListener("input", refresh); form.removeEventListener("change", refresh); };
  }, []);
  return <section ref={ref} className="workflow-preview" aria-label="Maintenance plan preview"><b>Review this plan</b>{lines.map(line => <p key={line}>{line}</p>)}</section>;
}
