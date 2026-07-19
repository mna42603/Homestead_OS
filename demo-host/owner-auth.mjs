import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";

const digestPattern = /^(?:sha256:)?([a-f0-9]{64})$/i;

export function normalizeOwnerIdentity(identity) {
  return String(identity || "").trim().toLowerCase();
}

export function ownerIdentityDigest(identity) {
  return createHash("sha256").update(normalizeOwnerIdentity(identity), "utf8").digest("hex");
}

export async function readOwnerIdentityAllowlist(path) {
  if (!path) return new Set();
  const content = await readFile(path, "utf8");
  const digests = new Set();
  for (const line of content.split(/\r?\n/)) {
    const value = line.trim();
    if (!value || value.startsWith("#")) continue;
    const match = value.match(digestPattern);
    if (!match) throw new Error("Owner identity allowlist contains an invalid digest.");
    digests.add(match[1].toLowerCase());
  }
  return digests;
}

export function authorizeOwnerIdentity(identity, allowlist) {
  const digest = ownerIdentityDigest(identity);
  const candidate = Buffer.from(digest, "hex");
  const authorized = [...allowlist].some((allowed) => {
    const expected = Buffer.from(allowed, "hex");
    return expected.length === candidate.length && timingSafeEqual(expected, candidate);
  });
  return authorized ? { actorId: "OWNER-" + digest.slice(0, 12).toUpperCase() } : null;
}

export function createOwnerSessionManager({ ttlMs = 30 * 60_000, clock = () => Date.now() } = {}) {
  const sessions = new Map();
  const prune = () => {
    const now = clock();
    for (const [token, session] of sessions) if (session.expiresAt <= now) sessions.delete(token);
  };
  return {
    issue(actorId) {
      prune();
      const token = randomBytes(24).toString("base64url");
      const csrf = randomBytes(24).toString("base64url");
      const session = { actorId, csrf, expiresAt: clock() + ttlMs };
      sessions.set(token, session);
      return { token, ...session };
    },
    resolve(token, actorId) {
      prune();
      const session = typeof token === "string" ? sessions.get(token) : null;
      return session && session.actorId === actorId ? session : null;
    },
    validate(token, actorId, csrf) {
      const session = this.resolve(token, actorId);
      if (!session || typeof csrf !== "string") return false;
      const actual = Buffer.from(csrf);
      const expected = Buffer.from(session.csrf);
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    },
    revoke(token) {
      if (typeof token === "string") sessions.delete(token);
    },
  };
}
