import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { createLocalParticipant } from "./identityModel";
import { buildHomeschoolExport, createHomeschoolExportArchive, createHomeschoolExportFiles, renderHomeschoolExportMarkdown } from "./homeschoolExport";
import { saveHouseholdEducationProfile, createLearnerProfile } from "./homeschoolProfiles";
import { addResource } from "./homeschoolResources";
import { createResourcePlan } from "./homeschoolResourcePlans";
import { addLearnerRecord } from "./homeschoolRecords";
import { installContentPack } from "./homeschoolContentPacks";

class MemoryStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("Homeschool local export", () => {
  it("exports household-owned plans, corrections, provenance, content versions, and history without mutation", async () => {
    const storage = new MemoryStorage();
    const owner = createLocalParticipant({ displayName: "Owner", type: "owner" }, storage);
    const learner = createLocalParticipant({ displayName: "Learner", type: "dependent" }, storage);
    const actor = { id: owner.id };
    saveHouseholdEducationProfile({ actor, goals: "Curious learning", preferences: "Outside first" }, storage);
    createLearnerProfile({ actor, participantId: learner.id, gradeReference: "5" }, storage);
    const { resource } = addResource({ actor, title: "Unknown field guide", state: "using" }, storage);
    const plan = createResourcePlan({ actor, resourceId: resource.id, learnerIds: [learner.id], term: "Fall", overrides: "Use a slower pace" }, storage);
    const original = addLearnerRecord({ actor, learnerId: learner.id, model: "mastery", value: "Emerging", occurredOn: "2026-08-14" }, storage);
    addLearnerRecord({ actor, learnerId: learner.id, model: "mastery", value: "Secure", occurredOn: "2026-08-15", correctsId: original.id }, storage);
    installContentPack({ actor, pack: { id: "pack:science", publisherId: "publisher:one", label: "Science", version: "1", schemaVersion: 1, provenance: "Publisher", integrity: "sha256:example", license: "CC-BY", authorized: true, dependencies: [], metadata: {} } }, storage);

    const exported = buildHomeschoolExport(actor, storage);
    const files = createHomeschoolExportFiles(actor, storage);
    expect(exported.documents.resourcePlans.plans[plan.id]?.overrides).toBe("Use a slower pace");
    expect(Object.values(exported.documents.records.records).filter((record) => record.correctsId === original.id)).toHaveLength(1);
    expect(exported.documents.contentPacks.packs["pack:science"]?.version).toBe("1");
    expect(renderHomeschoolExportMarkdown(exported)).toContain("Content pack provenance");
    expect(files.json).toContain("Unknown field guide");
    expect(files.markdown).toContain("Plan overrides: 1");
    const archive = await createHomeschoolExportArchive(actor, storage);
    const zip = await JSZip.loadAsync(archive.data);
    expect(archive.fileName).toMatch(/\.zip$/);
    expect(Object.keys(zip.files)).toHaveLength(2);
    const jsonName = Object.keys(zip.files).find(name => name.endsWith(".json"))!;
    const reportName = Object.keys(zip.files).find(name => name.endsWith(".md"))!;
    expect(JSON.parse(await zip.file(jsonName)!.async("string")).documents.resourcePlans.plans[plan.id].overrides).toBe("Use a slower pace");
    expect(await zip.file(reportName)!.async("string")).toContain("Content pack provenance");
  });

  it("does not allow a learner to export household education records", () => {
    const storage = new MemoryStorage();
    const learner = createLocalParticipant({ displayName: "Learner", type: "dependent" }, storage);
    expect(() => buildHomeschoolExport({ id: learner.id }, storage)).toThrow("Only an authorized adult");
  });
});