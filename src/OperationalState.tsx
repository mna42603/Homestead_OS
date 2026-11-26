import type { ReactNode } from "react";

export type OperationalStateKind = "empty" | "filtered" | "setup" | "restricted" | "unavailable" | "offline" | "stale" | "error";

type OperationalStateProps = {
  kind: OperationalStateKind;
  title: string;
  detail: string;
  action?: { label: string; onClick?: () => void; href?: string };
  icon?: ReactNode;
};

export function OperationalState({ kind, title, detail, action, icon }: OperationalStateProps) {
  return <section className={`operational-state operational-state-${kind}`} role={kind === "error" ? "alert" : "status"} data-state={kind}>
    {icon && <span className="operational-state-icon" aria-hidden="true">{icon}</span>}
    <div><h3>{title}</h3><p>{detail}</p>{action && (action.href ? <a className="secondary" href={action.href}>{action.label}</a> : <button data-process-action className="secondary" type="button" onClick={action.onClick}>{action.label}</button>)}</div>
  </section>;
}