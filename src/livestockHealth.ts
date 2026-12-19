import { dateOnlyFromLocalDate } from "./canonicalValues";
import { listMembershipParticipants } from "./membershipModel";
import { policyPermissionFor } from "./authorizationPolicy";
import type { UserAccount } from "./userAccounts";
import { LIVESTOCK_HEALTH_KEY, LIVESTOCK_HISTORY_KEY, livestockStorage, livestockAuthorityStorage } from "./livestockStorage";
import { loadAnimalRecords } from "./livestockDomain";
import { loadLivestockGroups, adjustLivestockCount } from "./livestockGroups";
import { synchronizeSourceRoutine, type SourceSyncResult } from "./sourceSynchronization";

export type LivestockHealthKind =
  | "symptoms" | "diagnosis" | "medication" | "treatment" | "vaccination"
  | "parasite-management" | "injury" | "isolation" | "quarantine"
  | "mortality" | "necropsy" | "veterinary-consultation";
export type HealthTarget =
  | { type: "animal"; ids: [string] }
  | { type: "animals"; ids: string[] }
  | { type: "group"; ids: [string] }
  | { type: "housing-group"; ids: [string] };
export type MedicationCourse = {
  name: string;
  dosage: string;
  route: string;
  frequency: string;
  startDate: string;
  endDate: string;
  lastDoseDate: string;
  withdrawalDays: { meat: number; milk: number; eggs: number };
};
export type HealthFollowUp = {
  id: string;
  title: string;
  dueDate: string;
  time: string;
  reminderMinutes: number | null;
  assigneeIds: string[];
  outputType: "actionable" | "informational" | "both";
};
export type LivestockHealthRecord = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  kind: LivestockHealthKind;
  target: HealthTarget;
  occurredAt: string;
  symptoms: string;
  diagnosis: string;
  details: string;
  medication: MedicationCourse | null;
  followUps: HealthFollowUp[];
  isolationLocation: string;
  veterinarian: string;
  mortality: null | { quantity: number; speciesId: string; breedId: string | null; cause: string };
  privacy: "sensitive-health";
  recordedByAccountId: string;
  recordedAt: string;
};
export type WithdrawalWindow = { product: "meat" | "milk" | "eggs"; days: number; clearAt: string; active: boolean };
export type MedicationLifecycle = "none" | "prescribed" | "administering" | "withdrawal" | "cleared";
type Store = Pick<Storage, "getItem" | "setItem">;

export class LivestockHealthPermissionError extends Error {
  readonly code = "health-permission-denied";
  constructor() { super("Sensitive livestock health records require Livestock permission and an active manager or veterinarian membership."); }
}
export class LivestockHealthValidationError extends Error {
  readonly code = "invalid-health-record";
}

const read = (storage: Pick<Storage, "getItem">) => {
  try {
    const value = JSON.parse(storage.getItem(LIVESTOCK_HEALTH_KEY) ?? "[]");
    return Array.isArray(value) ? value as LivestockHealthRecord[] : [];
  } catch {
    return [];
  }
};
const levelRank = { none: 0, view: 1, participate: 2, manage: 3 } as const;
const addDays = (date: string, days: number) => {
  const value = new Date(date + "T00:00:00.000Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const today = () => dateOnlyFromLocalDate(new Date());
const stamp = () => new Date().toISOString();

export function livestockHealthPermission(
  account: UserAccount | null,
  action: "view" | "manage",
  storage: Store = localStorage,
) {
  if (!account?.active) return { allowed: false, role: null };
  const authority = livestockAuthorityStorage(storage);
  const level = policyPermissionFor(account, "livestock", authority);
  const participant = listMembershipParticipants(authority).find((item) => item.participant?.accountId === account.id);
  const roles = participant?.membership.status === "active" ? participant.membership.roles : [];
  const manager = account.role === "owner" || account.role === "parent" || roles.includes("manager") || roles.includes("owner");
  const veterinarian = roles.includes("veterinarian");
  const required = action === "manage" ? 2 : 1;
  return {
    allowed: (manager || veterinarian) && levelRank[level] >= required,
    role: veterinarian ? "veterinarian" as const : manager ? "manager" as const : null,
  };
}

function requirePermission(account: UserAccount | null, action: "view" | "manage", storage: Store) {
  if (!livestockHealthPermission(account, action, storage).allowed) throw new LivestockHealthPermissionError();
}

export function loadLivestockHealth(
  account: UserAccount | null,
  storage: Store = livestockStorage,
) {
  requirePermission(account, "view", storage);
  return read(storage);
}

export function migrateLegacyLivestockHealth(
  account: UserAccount | null,
  storage: Store = livestockStorage,
) {
  requirePermission(account, "manage", storage);
  let legacy: Array<{ id?: unknown; animalId?: unknown; kind?: unknown; date?: unknown; detail?: unknown }> = [];
  try {
    const value = JSON.parse(storage.getItem(LIVESTOCK_HISTORY_KEY) ?? "[]");
    if (Array.isArray(value)) legacy = value;
  } catch {
    throw new LivestockHealthValidationError("Legacy livestock history is unreadable and was not changed.");
  }
  const records = read(storage);
  const operationIds = new Set(records.map((item) => item.operationId));
  const migrated = legacy.flatMap((item, index): LivestockHealthRecord[] => {
    if (item.kind !== "Health" || typeof item.animalId !== "string" || typeof item.detail !== "string") return [];
    const legacyId = typeof item.id === "string" && item.id ? item.id : String(index + 1);
    const operationId = "legacy-health:" + legacyId;
    if (operationIds.has(operationId)) return [];
    operationIds.add(operationId);
    const occurredDate = typeof item.date === "string" && item.date ? item.date : today();
    return [{
      schemaVersion: 1,
      id: "health:legacy:" + legacyId,
      operationId,
      kind: "symptoms",
      target: { type: "animal", ids: [item.animalId] },
      occurredAt: occurredDate + "T12:00:00.000Z",
      symptoms: "",
      diagnosis: "",
      details: item.detail,
      medication: null,
      followUps: [],
      isolationLocation: "",
      veterinarian: "",
      mortality: null,
      privacy: "sensitive-health",
      recordedByAccountId: account!.id,
      recordedAt: stamp(),
    }];
  });
  if (migrated.length) storage.setItem(LIVESTOCK_HEALTH_KEY, JSON.stringify([...records, ...migrated]));
  return { migrated: migrated.length, sourcePreserved: true };
}

export function withdrawalWindows(course: MedicationCourse, asOf = today()): WithdrawalWindow[] {
  const lastDose = course.lastDoseDate || course.endDate || course.startDate;
  return (["meat", "milk", "eggs"] as const).map((product) => {
    const days = course.withdrawalDays[product];
    const clearAt = addDays(lastDose, days);
    return { product, days, clearAt, active: days > 0 && asOf < clearAt };
  });
}

export function medicationLifecycle(course: MedicationCourse | null, asOf = today()): MedicationLifecycle {
  if (!course) return "none";
  if (asOf < course.startDate) return "prescribed";
  const lastDose = course.lastDoseDate || course.endDate || course.startDate;
  if (asOf <= lastDose) return "administering";
  return withdrawalWindows(course, asOf).some((window) => window.active) ? "withdrawal" : "cleared";
}

export function healthFollowUpRoutines(record: LivestockHealthRecord) {
  return record.followUps.map((followUp) => ({
    source: "livestock" as const,
    sourceRecordId: record.id,
    sourceRoutineId: followUp.id,
    sourceStageId: record.kind,
    outputType: followUp.outputType,
    enabled: true,
    title: followUp.title,
    description: "Sensitive livestock health follow-up. Open Livestock to view authorized clinical details.",
    dueDate: followUp.dueDate,
    time: followUp.time,
    recurrence: "none" as const,
    reminderMinutes: followUp.reminderMinutes,
    category: "care",
    defaultAssigneeIds: followUp.assigneeIds,
    visibility: "assigned" as const,
    verificationRequired: true,
    adapterVersion: "1",
  }));
}

function validateTarget(target: HealthTarget, storage: Store) {
  if (!target.ids.length || new Set(target.ids).size !== target.ids.length) throw new LivestockHealthValidationError("Choose unique health targets.");
  if (target.type === "animal" || target.type === "animals") {
    const known = new Set(loadAnimalRecords(storage).map((item) => item.id));
    if (target.ids.some((id) => !known.has(id))) throw new LivestockHealthValidationError("A selected animal was not found.");
  } else if (target.type === "group") {
    const known = new Set(loadLivestockGroups(storage).map((item) => item.id));
    if (target.ids.some((id) => !known.has(id))) throw new LivestockHealthValidationError("The selected livestock group was not found.");
  } else if (!target.ids[0].trim()) throw new LivestockHealthValidationError("Housing group ID is required.");
}

export function recordLivestockHealth(
  input: Omit<LivestockHealthRecord, "schemaVersion" | "id" | "recordedByAccountId" | "recordedAt" | "privacy"> & { id?: string },
  account: UserAccount | null,
  storage: Store = livestockStorage,
  options: { synchronize?: boolean } = {},
) {
  requirePermission(account, "manage", storage);
  const records = read(storage);
  const existing = records.find((item) => item.operationId === input.operationId);
  if (existing) return { record: existing, replayed: true, syncResults: [] as SourceSyncResult[] };
  validateTarget(input.target, storage);
  if (!input.operationId.trim() || !input.details.trim()) throw new LivestockHealthValidationError("Operation ID and clinical details are required.");
  if (input.medication) {
    if (!input.medication.name.trim() || !input.medication.dosage.trim() || !input.medication.startDate) throw new LivestockHealthValidationError("Medication name, dosage, and start date are required.");
    if (input.medication.endDate && input.medication.endDate < input.medication.startDate) throw new LivestockHealthValidationError("Medication end cannot precede its start.");
    if (Object.values(input.medication.withdrawalDays).some((days) => !Number.isInteger(days) || days < 0)) throw new LivestockHealthValidationError("Withdrawal periods must be non-negative whole days.");
  }
  if (input.kind === "mortality") {
    if (!input.mortality || input.mortality.quantity <= 0) throw new LivestockHealthValidationError("Mortality quantity and species are required.");
    if (input.target.type === "group") {
      const adjustment = adjustLivestockCount({
        operationId: input.operationId + ":mortality",
        groupId: input.target.ids[0],
        kind: "mortality",
        quantity: input.mortality.quantity,
        speciesId: input.mortality.speciesId,
        breedId: input.mortality.breedId,
        occurredAt: input.occurredAt,
        note: input.mortality.cause || input.details,
      }, storage);
      if (!adjustment.ok) throw new LivestockHealthValidationError(adjustment.error);
    }
  }
  const record: LivestockHealthRecord = {
    ...input,
    schemaVersion: 1,
    id: input.id ?? "health:" + crypto.randomUUID(),
    recordedByAccountId: account!.id,
    recordedAt: stamp(),
    privacy: "sensitive-health",
  };
  storage.setItem(LIVESTOCK_HEALTH_KEY, JSON.stringify([...records, record]));
  const syncResults = options.synchronize === false ? [] : healthFollowUpRoutines(record).map(synchronizeSourceRoutine);
  return { record, replayed: false, syncResults };
}
