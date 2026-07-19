import { demoCapabilityRegistry, demoRouteFor, normalizeDemoRoute } from "./demoRegistry";

export type FeedbackTargetType =
  | "page"
  | "section"
  | "tab"
  | "record"
  | "field"
  | "action"
  | "modal"
  | "status"
  | "message";

export type FeedbackTargetSelection = {
  id: string;
  pageId: string;
  pageTitle: string;
  route: string;
  moduleId: string;
  capabilityId: string;
  type: FeedbackTargetType;
  label: string;
  entityType: string | null;
  demoRecordId: string | null;
  activeTab: string | null;
  subview: string | null;
  modal: string | null;
  workflowStep: string | null;
  parentTargetIds: string[];
};

export type FeedbackTargetCandidate = FeedbackTargetSelection & {
  element: HTMLElement;
  key: string;
};

const stableId = /^[a-z0-9][a-z0-9._-]{0,119}$/i;
const safeId = (value: string | undefined) => value && stableId.test(value) ? value : null;
const compact = (value: string | null | undefined, limit = 120) =>
  String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);

function routeMetadata(windowRef: Window) {
  const route = normalizeDemoRoute(windowRef.location.hash.slice(1) || "overview");
  return { route, registered: demoRouteFor(route) };
}

export function declaredFeedbackTargetIds(windowRef: Window = window) {
  const { registered } = routeMetadata(windowRef);
  return new Set([
    ...demoCapabilityRegistry.shellTargets,
    ...(registered?.feedbackTargets ?? []),
  ]);
}

export function isDeclaredFeedbackTarget(id: string, windowRef: Window = window) {
  return stableId.test(id) && declaredFeedbackTargetIds(windowRef).has(id);
}

function inferType(element: HTMLElement, id: string): FeedbackTargetType {
  const declared = safeId(element.dataset.feedbackType) as FeedbackTargetType | null;
  if (declared && ["page","section","tab","record","field","action","modal","status","message"].includes(declared)) return declared;
  if (element.dataset.entityType) return "record";
  if (id.endsWith(".root")) return "page";
  if (element.matches("button,a,[role='button']")) return "action";
  if (element.matches("input,select,textarea,label,fieldset")) return "field";
  if (element.matches("[role='dialog'],dialog")) return "modal";
  if (element.matches("[role='status'],[role='alert']")) return "status";
  return "section";
}

function accessibleLabel(element: HTMLElement, id: string) {
  const labelledBy = element.getAttribute("aria-labelledby");
  const labelledText = labelledBy
    ? labelledBy.split(/\s+/).map((item) => document.getElementById(item)?.textContent ?? "").join(" ")
    : "";
  return compact(
    element.dataset.feedbackLabel
      || element.getAttribute("aria-label")
      || labelledText
      || element.querySelector("h1,h2,h3,legend,label")?.textContent
      || element.textContent
      || id,
  ) || id;
}

export function feedbackTargetFromElement(
  element: HTMLElement,
  windowRef: Window = window,
): FeedbackTargetCandidate | null {
  const id = safeId(element.dataset.feedbackId);
  if (!id || !isDeclaredFeedbackTarget(id, windowRef)) return null;
  const { route, registered } = routeMetadata(windowRef);
  if (!registered) return null;
  const parents = [...element.parentElement?.closest("[data-feedback-id]") ? [element.parentElement.closest<HTMLElement>("[data-feedback-id]")] : []]
    .filter((parent): parent is HTMLElement => Boolean(parent))
    .map((parent) => safeId(parent.dataset.feedbackId))
    .filter((parent): parent is string => Boolean(parent) && parent !== id);
  const entityType = safeId(element.dataset.entityType);
  const demoRecordId = safeId(element.dataset.demoRecordId);
  const selection: FeedbackTargetSelection = {
    id,
    pageId: registered.pageId,
    pageTitle: registered.pageTitle,
    route: "#" + route,
    moduleId: registered.moduleId,
    capabilityId: registered.capabilityId,
    type: inferType(element, id),
    label: accessibleLabel(element, id),
    entityType,
    demoRecordId,
    activeTab: safeId(element.dataset.demoTab),
    subview: safeId(element.dataset.demoSubview),
    modal: safeId(element.dataset.demoModal),
    workflowStep: safeId(element.dataset.demoWorkflowStep),
    parentTargetIds: parents,
  };
  return { ...selection, element, key: id + ":" + (demoRecordId ?? "") };
}

export function listFeedbackTargets(documentRef: Document = document, windowRef: Window = window) {
  const candidates = [...documentRef.querySelectorAll<HTMLElement>("[data-feedback-id]")]
    .filter((element) => !element.hidden && element.getAttribute("aria-hidden") !== "true")
    .map((element) => feedbackTargetFromElement(element, windowRef))
    .filter((value): value is FeedbackTargetCandidate => Boolean(value));
  return candidates.filter((candidate, index) =>
    candidates.findIndex((item) => item.element === candidate.element) === index,
  );
}

export function closestFeedbackTarget(value: EventTarget | null, windowRef: Window = window) {
  if (!(value instanceof Element)) return null;
  const element = value.closest<HTMLElement>("[data-feedback-id]");
  return element ? feedbackTargetFromElement(element, windowRef) : null;
}
