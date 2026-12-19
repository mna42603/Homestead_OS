import { expect } from "vitest";
import { createLocalParticipant } from "./identityModel";
import { createLearnerProfile, loadHomeschoolProfiles, saveHouseholdEducationProfile, setLearnerProfileState, updateLearnerProfile } from "./homeschoolProfiles";
import { addEvidence, addLearnerRecord, createPortfolio, loadHomeschoolRecords, progressModels, recordAttendance } from "./homeschoolRecords";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { dateOnlyFromLocalDate } from "./canonicalValues";

export async function exerciseInstalledHomeschool(ownerId: string) {
  const actor = { id: ownerId }, learner = createLocalParticipant({ displayName: "Synthetic overnight learner", type: "dependent" });
  saveHouseholdEducationProfile({ actor, goals: "Synthetic daily reading", preferences: "Short lessons" });
  const profile = createLearnerProfile({ actor, participantId: learner.id });
  updateLearnerProfile({ actor, learnerProfileId: profile.id, gradeReference: "Synthetic grade" });
  setLearnerProfileState({ actor, learnerProfileId: profile.id, state: "graduated" });
  expect(loadHomeschoolProfiles().learners[profile.id].state).toBe("graduated");
  setLearnerProfileState({ actor, learnerProfileId: profile.id, state: "active" });
  const date = dateOnlyFromLocalDate(new Date());
  const evidence = (["photo", "file", "link", "work-sample", "note"] as const).map(kind => addEvidence({ actor, learnerId: learner.id, kind, label: `Synthetic ${kind}`, reference: "synthetic:local-reference" }));
  const records = progressModels.map(model => addLearnerRecord({ actor, learnerId: learner.id, model, value: `Synthetic ${model}`, occurredOn: date, evidenceIds: [evidence[0].id] }));
  addLearnerRecord({ actor, learnerId: learner.id, model: records[0].model, value: "Synthetic correction", occurredOn: date, correctsId: records[0].id });
  for (const status of ["present", "absent", "excused", "field-learning"] as const) recordAttendance({ actor, learnerId: learner.id, date, status, note: `Synthetic ${status}` });
  createPortfolio({ actor, learnerId: learner.id, title: "Synthetic portfolio", evidenceIds: evidence.map(item => item.id), recordIds: records.map(item => item.id) });
  await productionDataPlatform.flush();
  verifyInstalledHomeschool();
}

export function verifyInstalledHomeschool() {
  const profiles = loadHomeschoolProfiles(), records = loadHomeschoolRecords();
  expect(profiles.household?.goals).toBe("Synthetic daily reading");
  expect(Object.values(profiles.learners)).toHaveLength(1);
  expect(Object.values(profiles.learners)[0]).toMatchObject({ state: "active", gradeReference: "Synthetic grade" });
  expect(Object.values(records.records)).toHaveLength(8);
  expect(Object.values(records.records).filter(record => record.correctsId)).toHaveLength(1);
  expect(Object.values(records.attendance)).toHaveLength(4);
  expect(Object.values(records.evidence)).toHaveLength(5);
  expect(Object.values(records.portfolios)).toHaveLength(1);
}
