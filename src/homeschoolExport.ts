import JSZip from "jszip";
import { loadCompetencies } from "./homeschoolCompetencies";
import { loadContentPacks } from "./homeschoolContentPacks";
import { loadLearningActivities } from "./homeschoolIntegrations";
import { loadHomeschoolPlanning } from "./homeschoolPlanning";
import { canAccessHomeschool, loadHomeschoolProfiles, type HomeschoolActor } from "./homeschoolProfiles";
import { loadRecommendations } from "./homeschoolRecommendations";
import { loadHomeschoolRecords } from "./homeschoolRecords";
import { loadResourcePlans } from "./homeschoolResourcePlans";
import { loadResourceLibrary } from "./homeschoolResources";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type HomeschoolExport = {
  schemaVersion: 1;
  exportedAt: string;
  farmContextId: string;
  documents: {
    profiles: ReturnType<typeof loadHomeschoolProfiles>;
    resources: ReturnType<typeof loadResourceLibrary>;
    resourcePlans: ReturnType<typeof loadResourcePlans>;
    planning: ReturnType<typeof loadHomeschoolPlanning>;
    records: ReturnType<typeof loadHomeschoolRecords>;
    competencies: ReturnType<typeof loadCompetencies>;
    recommendations: ReturnType<typeof loadRecommendations>;
    learningActivities: ReturnType<typeof loadLearningActivities>;
    contentPacks: ReturnType<typeof loadContentPacks>;
  };
};

function requireExportAccess(actor: HomeschoolActor, storage: StorageLike) {
  if (!canAccessHomeschool(actor, "manage", null, storage)) throw new Error("Only an authorized adult can export household education records.");
}

const count = (value: Record<string, unknown>) => Object.keys(value).length;
const line = (label: string, value: string | number) => `- ${label}: ${value}`;

export function buildHomeschoolExport(actor: HomeschoolActor, storage: StorageLike = localStorage): HomeschoolExport {
  requireExportAccess(actor, storage);
  const profiles = loadHomeschoolProfiles(storage);
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    farmContextId: profiles.farmContextId,
    documents: {
      profiles,
      resources: loadResourceLibrary(storage),
      resourcePlans: loadResourcePlans(storage),
      planning: loadHomeschoolPlanning(storage),
      records: loadHomeschoolRecords(storage),
      competencies: loadCompetencies(storage),
      recommendations: loadRecommendations(storage),
      learningActivities: loadLearningActivities(storage),
      contentPacks: loadContentPacks(storage),
    },
  };
}

export function renderHomeschoolExportMarkdown(value: HomeschoolExport) {
  const { documents } = value;
  const learners = Object.values(documents.profiles.learners);
  const records = documents.records;
  const lines = [
    "# Homeschool records export",
    "",
    line("Exported", value.exportedAt),
    line("Export schema", value.schemaVersion),
    line("Farm context", value.farmContextId),
    "",
    "## Household education profile",
    documents.profiles.household ? line("Goals", documents.profiles.household.goals || "Not recorded") : "No household education profile recorded.",
    documents.profiles.household ? line("Preferences", documents.profiles.household.preferences || "Not recorded") : "",
    "",
    "## Learners",
    learners.length ? learners.map((learner) => `- ${learner.id} — ${learner.state}${learner.gradeReference ? ` · ${learner.gradeReference}` : ""}`).join("\n") : "No learner profiles recorded.",
    "",
    "## Plans and schedules",
    line("Resources", count(documents.resources.resources)),
    line("Resource editions", count(documents.resources.editions)),
    line("Resource plans", count(documents.resourcePlans.plans)),
    line("Plan templates", count(documents.resourcePlans.templates)),
    line("Plan overrides", Object.values(documents.resourcePlans.plans).filter((plan) => Boolean(plan.overrides)).length),
    line("School years", count(documents.planning.years)),
    line("Courses", count(documents.planning.courses)),
    line("Schedule reviews", count(documents.planning.reviews)),
    "",
    "## Progress, attendance, and portfolio",
    line("Progress and correction entries", count(records.records)),
    line("Corrections", Object.values(records.records).filter((record) => record.correctsId !== null).length),
    line("Attendance entries", count(records.attendance)),
    line("Evidence items", count(records.evidence)),
    line("Credits", count(records.credits)),
    line("Portfolios", count(records.portfolios)),
    "",
    "## Learning activity provenance",
    line("Adult-approved learning activities", count(documents.learningActivities.activities)),
    line("Private profile audit entries", documents.profiles.audit.length),
    "",
    "## Competencies and recommendations",
    line("Frameworks", count(documents.competencies.frameworks)),
    line("Competencies", count(documents.competencies.competencies)),
    line("Mappings", count(documents.competencies.mappings)),
    line("Family check-ins", count(documents.recommendations.checkIns)),
    "",
    "## Content pack provenance",
    Object.values(documents.contentPacks.packs).length
      ? Object.values(documents.contentPacks.packs).map((pack) => `- ${pack.label} ${pack.version} — ${pack.provenance}; ${pack.license}; ${pack.state}; integrity ${pack.integrity}`).join("\n")
      : "No content packs recorded.",
    "",
    "This export is local-only. It includes household-owned plans, overrides, observations, corrections, provenance, content/edition versions, and history; it does not upload records or change them.",
  ];
  return lines.filter(Boolean).join("\n");
}

export function createHomeschoolExportFiles(actor: HomeschoolActor, storage: StorageLike = localStorage) {
  const value = buildHomeschoolExport(actor, storage);
  const stamp = value.exportedAt.replace(/[:.]/g, "-");
  return {
    json: JSON.stringify(value, null, 2),
    markdown: renderHomeschoolExportMarkdown(value),
    jsonFileName: `homeschool-records-${stamp}.json`,
    markdownFileName: `homeschool-records-${stamp}.md`,
  };
}

export async function createHomeschoolExportArchive(actor: HomeschoolActor, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const files = createHomeschoolExportFiles(actor, storage);
  const archive = new JSZip();
  archive.file(files.jsonFileName, files.json);
  archive.file(files.markdownFileName, files.markdown);
  return { fileName: files.jsonFileName.replace(/\.json$/, ".zip"), data: await archive.generateAsync({ type: "arraybuffer" }) };
}

export async function downloadHomeschoolExport(actor: HomeschoolActor) {
  const archive = await createHomeschoolExportArchive(actor);
  const url = URL.createObjectURL(new Blob([archive.data], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = archive.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}