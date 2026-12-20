import { dateOnlyFromLocalDate } from "./canonicalValues";
import { loadAnimalRecords, saveAnimalRecords } from "./livestockDomain";
import { loadLivestockGroups } from "./livestockGroups";
import { LIVESTOCK_HISTORY_KEY, livestockStorage } from "./livestockStorage";
import { moveLivestockHousing } from "./livestockHousing";
import { recordLivestockHealth } from "./livestockHealth";
import { createLivestockCareRoutine } from "./livestockCareRoutines";
import { loadSessionAccount } from "./userAccounts";
import { sessionLocationViewer } from "./landModel";

export type CareAction = "Checked" | "Weighed" | "Moved" | "Medicine";
export type CareSubject = { type: "animal" | "group"; id: string };

type HistoryItem = { id: string; animalId: string; kind: "Weight" | "Health" | "Move" | "Note"; date: string; detail: string };

const loadHistory = (): HistoryItem[] => {
  try {
    const value = JSON.parse(livestockStorage.getItem(LIVESTOCK_HISTORY_KEY) ?? "[]");
    return Array.isArray(value) ? value as HistoryItem[] : [];
  } catch {
    return [];
  }
};

function writeHistory(item: HistoryItem) {
  livestockStorage.setItem(LIVESTOCK_HISTORY_KEY, JSON.stringify([...loadHistory(), item]));
}

export function logLivestockCare(input: {
  subject: CareSubject;
  action: CareAction;
  note: string;
  date: string;
  weight: string;
  photoName: string;
  followUpTitle: string;
  followUpDate: string;
  locationId: string;
}) {
  const date = input.date || dateOnlyFromLocalDate(new Date());
  const detailParts = [input.note.trim(), input.photoName ? `Photo: ${input.photoName}` : ""].filter(Boolean);
  const animals = loadAnimalRecords();
  const groups = loadLivestockGroups();
  const subjectName = input.subject.type === "animal"
    ? animals.find((item) => item.id === input.subject.id)?.name
    : groups.find((item) => item.id === input.subject.id)?.name;
  if (!subjectName) return { ok: false as const, error: "Choose an animal or flock." };

  if (input.action === "Medicine") {
    const account = loadSessionAccount();
    try {
      recordLivestockHealth({
        operationId: crypto.randomUUID(),
        kind: "medication",
        target: input.subject.type === "group" ? { type: "group", ids: [input.subject.id] } : { type: "animal", ids: [input.subject.id] },
        occurredAt: `${date}T12:00:00.000Z`,
        symptoms: "",
        diagnosis: "",
        details: detailParts.join(" · ") || "Medicine given.",
        medication: {
          name: input.note.trim() || "Medicine",
          dosage: "as directed",
          route: "not recorded",
          frequency: "as directed",
          startDate: date,
          endDate: date,
          lastDoseDate: date,
          withdrawalDays: { meat: 0, milk: 0, eggs: 0 },
        },
        followUps: input.followUpTitle.trim() && input.followUpDate ? [{
          id: crypto.randomUUID(), title: input.followUpTitle.trim(), dueDate: input.followUpDate, time: "",
          reminderMinutes: 60, assigneeIds: [], outputType: "actionable",
        }] : [],
        isolationLocation: "",
        veterinarian: "",
        mortality: null,
      }, account);
    } catch (reason) {
      return { ok: false as const, error: reason instanceof Error ? reason.message : "The medicine record could not be saved." };
    }
  } else if (input.action === "Moved" && input.locationId) {
    const moved = moveLivestockHousing({
      operationId: crypto.randomUUID(),
      subjectType: input.subject.type,
      subjectId: input.subject.id,
      toLocationId: input.locationId,
      housingAssetIds: [],
      kind: "housing-change",
      occurredAt: `${date}T12:00:00.000Z`,
      note: detailParts.join(" · "),
      actor: sessionLocationViewer(),
    });
    if (!moved.ok) return { ok: false as const, error: moved.message };
  } else {
    const kind = input.action === "Weighed" ? "Weight" : input.action === "Moved" ? "Move" : "Note";
    const detail = input.action === "Weighed"
      ? (input.weight.trim() || input.note.trim() || "Weight recorded")
      : (detailParts.join(" · ") || (input.action === "Moved" ? "Moved" : "Checked"));
    if (input.subject.type === "animal") {
      writeHistory({ id: crypto.randomUUID(), animalId: input.subject.id, kind, date, detail });
      if (kind === "Weight" && input.weight.trim()) {
        saveAnimalRecords(animals.map((animal) => animal.id === input.subject.id ? { ...animal, weight: input.weight.trim() } : animal));
      }
    } else {
      writeHistory({ id: crypto.randomUUID(), animalId: input.subject.id, kind, date, detail: `${subjectName}: ${detail}` });
    }
  }

  if (input.followUpTitle.trim() && input.followUpDate && input.action !== "Medicine") {
    createLivestockCareRoutine(
      { type: input.subject.type, id: input.subject.id },
      {
        id: crypto.randomUUID(),
        kind: "inspection",
        title: input.followUpTitle.trim(),
        description: input.note.trim(),
        dueDate: input.followUpDate,
        time: "",
        recurrence: "none",
        intervalDays: null,
        recurrenceEndDate: null,
        recurrenceCount: null,
        reminderMinutes: 60,
        assigneeIds: [],
        outputType: "actionable",
        visibility: "household",
        verificationRequired: false,
      },
    );
  }

  return { ok: true as const };
}
