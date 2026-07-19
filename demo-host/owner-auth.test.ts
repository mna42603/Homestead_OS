// @ts-nocheck
import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  authorizeOwnerIdentity,
  createOwnerSessionManager,
  ownerIdentityDigest,
  readOwnerIdentityAllowlist,
} from "./owner-auth.mjs";

let directory = "";
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = "";
});

describe("separate owner authorization", () => {
  it("uses only hashed identities and returns a privacy-safe actor ID", async () => {
    directory = await mkdtemp(join(tmpdir(), "homestead-owner-auth-"));
    const path = join(directory, "owners.txt");
    const digest = ownerIdentityDigest("Owner@Example.com");
    await writeFile(path, "# owner identities\nsha256:" + digest + "\n");
    const allowlist = await readOwnerIdentityAllowlist(path);
    expect(authorizeOwnerIdentity("owner@example.com", allowlist)).toEqual({
      actorId: "OWNER-" + digest.slice(0, 12).toUpperCase(),
    });
    expect(authorizeOwnerIdentity("tester@example.com", allowlist)).toBeNull();
    expect(JSON.stringify([...allowlist])).not.toContain("owner@example.com");
  });

  it("issues expiring same-actor sessions with constant-time CSRF validation", () => {
    let now = 1_000;
    const sessions = createOwnerSessionManager({ ttlMs: 500, clock: () => now });
    const issued = sessions.issue("OWNER-ABC");
    expect(sessions.resolve(issued.token, "OWNER-ABC")).toMatchObject({ actorId: "OWNER-ABC" });
    expect(sessions.resolve(issued.token, "OWNER-OTHER")).toBeNull();
    expect(sessions.validate(issued.token, "OWNER-ABC", issued.csrf)).toBe(true);
    expect(sessions.validate(issued.token, "OWNER-ABC", "wrong")).toBe(false);
    now = 1_501;
    expect(sessions.resolve(issued.token, "OWNER-ABC")).toBeNull();
  });

  it("rejects plaintext or malformed allowlist entries", async () => {
    directory = await mkdtemp(join(tmpdir(), "homestead-owner-auth-"));
    const path = join(directory, "owners.txt");
    await writeFile(path, "owner@example.com\n");
    await expect(readOwnerIdentityAllowlist(path)).rejects.toThrow(/invalid digest/);
  });
});
