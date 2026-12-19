import { listTasks } from "./taskRepository";
import { navigationEligibility } from "./navigationEligibility";
import { productionDataPlatform, type PlatformRuntimeState } from "./dataPlatformRuntime";
import type { UserAccount } from "./userAccounts";
import type { Task } from "./taskDomain";

export type NotificationSeverity = "info" | "warning" | "critical";
export type NotificationRecord = { id: string; source: string; category: string; severity: NotificationSeverity; createdAt: string; title: string; detail: string; route: string; read: boolean; dismissedUntil: string | null };
const key = "hearthland.notifications.v1";
const now = () => new Date().toISOString();
const saved = (): Record<string, Pick<NotificationRecord, "read" | "dismissedUntil">> => { try { const value = JSON.parse(localStorage.getItem(key) ?? "{}"); return value && typeof value === "object" ? value : {}; } catch { return {}; } };
const store = (value: Record<string, Pick<NotificationRecord, "read" | "dismissedUntil">>) => localStorage.setItem(key, JSON.stringify(value));
export function setNotificationState(id: string, patch: Partial<Pick<NotificationRecord, "read" | "dismissedUntil">>) { const current = saved(); current[id] = { read: patch.read ?? current[id]?.read ?? false, dismissedUntil: patch.dismissedUntil ?? current[id]?.dismissedUntil ?? null }; store(current); window.dispatchEvent(new Event("hearthland-notifications-change")); }
export function deriveNotifications(account: UserAccount | null, platformState: PlatformRuntimeState, visibleTasks?: Task[]): NotificationRecord[] {
  const allowed = new Set(navigationEligibility(account).filter((item) => item.allowed).map((item) => item.moduleId));
  const records: Omit<NotificationRecord, "read" | "dismissedUntil">[] = [];
  if (allowed.has("module.tasks")) for (const task of (visibleTasks ?? listTasks({ archived: false })).filter((task) => !task.done && task.dueDate < now().slice(0, 10))) records.push({ id: `task-overdue:${task.id}`, source: "tasks", category: "overdue-work", severity: task.priority === "urgent" ? "critical" : "warning", createdAt: task.updatedAt, title: task.title, detail: `Overdue since ${task.dueDate}`, route: "tasks" });
  if (platformState === "blocked") records.push({ id: "system:migration-blocked", source: "data-platform", category: "migration", severity: "critical", createdAt: now(), title: "Local data migration needs attention", detail: productionDataPlatform.error ?? "Records were not changed. Review the recovery guidance.", route: "setup/network" });
  if (platformState === "compatibility") records.push({ id: "system:local-api-unavailable", source: "data-platform", category: "service-health", severity: "warning", createdAt: now(), title: "Local API unavailable", detail: "Running in local compatibility mode; transactional service health is not available.", route: "setup/network" });
  const states = saved(), cutoff = Date.now();
  return records.map((item) => ({ ...item, read: states[item.id]?.read ?? false, dismissedUntil: states[item.id]?.dismissedUntil ?? null })).filter((item) => !item.dismissedUntil || Date.parse(item.dismissedUntil) <= cutoff).sort((a, b) => (a.read === b.read ? b.createdAt.localeCompare(a.createdAt) : Number(a.read) - Number(b.read)));
}
export function unreadNotificationCount(records: NotificationRecord[]) { return records.filter((item) => !item.read).length; }
