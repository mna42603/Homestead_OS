// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createLocalParticipant } from "./identityModel";
import { acceptResourceImport, addResource, loadResourceLibrary, proposeResourceImport, rejectResourceImport, updateResource } from "./homeschoolResources";

afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("Homeschool resource library", () => {
  it("adds an unknown resource immediately with stable reusable Resource and ResourceEdition IDs", () => {
    const owner = createLocalParticipant({ displayName: "Library Owner", type: "owner" }, localStorage);
    const added = addResource({ actor: { id: owner.id }, title: "Grandpa's garden project", state: "using", kind: "project", localFileName: "garden-notes.pdf" }, localStorage);
    expect(added.resource.id).toMatch(/^resource:/);
    expect(added.edition.id).toMatch(/^resource-edition:/);
    expect(added.edition.resourceId).toBe(added.resource.id);
    expect(added.edition.metadataConfidence).toBe("unknown");
    const updated = updateResource({ actor: { id: owner.id }, resourceId: added.resource.id, state: "completed", tags: ["garden", "garden"] }, localStorage);
    expect(updated).toMatchObject({ state: "completed", tags: ["garden"] });
  });

  it("keeps paste/basic-import data as a review proposal until the user accepts it and replays safely", () => {
    const owner = createLocalParticipant({ displayName: "Library Owner", type: "owner" }, localStorage);
    const input = { actor: { id: owner.id }, operationKey: "book-list:one", rawText: "Wildflowers for Families\nBy Robin Reader" };
    const first = proposeResourceImport(input, localStorage), again = proposeResourceImport(input, localStorage);
    expect(again.id).toBe(first.id);
    expect(Object.keys(loadResourceLibrary(localStorage).resources)).toHaveLength(0);
    const accepted = acceptResourceImport({ actor: { id: owner.id }, proposalId: first.id, title: "Wildflowers for Families", kind: "book", state: "owned" }, localStorage);
    expect(accepted.replayed).toBe(false);
    expect(loadResourceLibrary(localStorage).imports[first.id]).toMatchObject({ status: "accepted", acceptedResourceId: accepted.resource.id });
    expect(acceptResourceImport({ actor: { id: owner.id }, proposalId: first.id, title: "Changed title" }, localStorage)).toMatchObject({ replayed: true, resource: { id: accepted.resource.id } });
  });

  it("retains rejected proposals without creating an authoritative resource", () => {
    const owner = createLocalParticipant({ displayName: "Library Owner", type: "owner" }, localStorage);
    const proposal = proposeResourceImport({ actor: { id: owner.id }, operationKey: "clipboard:reject", rawText: "Unverified recommendation" }, localStorage);
    expect(rejectResourceImport({ actor: { id: owner.id }, proposalId: proposal.id }, localStorage)).toMatchObject({ status: "rejected" });
    expect(Object.keys(loadResourceLibrary(localStorage).resources)).toHaveLength(0);
    expect(loadResourceLibrary(localStorage).audit.map(item => item.action)).toContain("import-rejected");
  });
});