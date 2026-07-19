import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const ACCESS_SCHEMA_VERSION = 1;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const emailKey = (email) => hash(String(email).trim().toLowerCase());
const nowIso = (clock) => clock().toISOString();

export function emptyAccessState(clock = () => new Date()) {
  return { version: ACCESS_SCHEMA_VERSION, enabled: true, round: { id: `round-${clock().toISOString().slice(0,10)}`, expiresAt: null }, testers: [] };
}
export async function readAccessState(path, clock = () => new Date()) {
  try {
    const value = JSON.parse(await readFile(path, "utf8"));
    if (value.version !== ACCESS_SCHEMA_VERSION || !Array.isArray(value.testers)) throw new Error("Unsupported access-state schema.");
    return value;
  } catch (error) {
    if (error?.code === "ENOENT") return emptyAccessState(clock);
    throw error;
  }
}
export async function writeAccessState(path, state) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(state, null, 2), { encoding: "utf8", mode: 0o600 });
  await rename(temporary, path);
}
export function createInvitation(state, { alias, email, expiresAt = null }, clock = () => new Date()) {
  if (!/^[a-z0-9][a-z0-9._-]{1,31}$/i.test(alias)) throw new Error("Alias must be 2-32 safe characters.");
  if (!String(email).includes("@")) throw new Error("A tester email is required.");
  const token = randomBytes(32).toString("base64url");
  const tester = {
    id: `T-${randomBytes(4).toString("hex").toUpperCase()}`,
    alias, email: String(email).trim().toLowerCase(), emailHash: emailKey(email),
    status: "invited", invitationHash: hash(token), invitedAt: nowIso(clock),
    acceptedAt: null, expiresAt, revokedAt: null, devices: {},
  };
  state.testers.push(tester);
  return { tester, token };
}
export function redeemInvitation(state, token, email, clock = () => new Date()) {
  const tester = state.testers.find((item) => item.invitationHash === hash(token));
  if (!tester || tester.status !== "invited") return { ok: false, reason: "invitation-invalid" };
  if (tester.emailHash !== emailKey(email)) return { ok: false, reason: "identity-mismatch" };
  if (tester.expiresAt && Date.parse(tester.expiresAt) <= clock().getTime()) {
    tester.status = "expired"; tester.invitationHash = null; return { ok: false, reason: "invitation-expired" };
  }
  tester.status = "active"; tester.acceptedAt = nowIso(clock); tester.invitationHash = null;
  return { ok: true, tester };
}
export function resolveTesterSession(state, email, deviceId, { clock = () => new Date(), maxDevices = 2, sessionMinutes = 60 } = {}) {
  const checkedAt = nowIso(clock);
  if (!state.enabled) return { state: "disabled", checkedAt };
  if (state.round.expiresAt && Date.parse(state.round.expiresAt) <= clock().getTime()) return { state: "expired", checkedAt, accessRoundId: state.round.id };
  const tester = state.testers.find((item) => item.emailHash === emailKey(email));
  if (!tester) return { state: "unauthenticated", checkedAt };
  if (tester.status === "revoked") return { state: "revoked", checkedAt, testerAccessId: tester.id, alias: tester.alias, accessRoundId: state.round.id };
  if (tester.status !== "active" || (tester.expiresAt && Date.parse(tester.expiresAt) <= clock().getTime())) {
    if (tester.status === "active") tester.status = "expired";
    return { state: "expired", checkedAt, testerAccessId: tester.id, alias: tester.alias, accessRoundId: state.round.id };
  }
  const cutoff = clock().getTime() - sessionMinutes * 60_000;
  tester.devices = Object.fromEntries(Object.entries(tester.devices ?? {}).filter(([, seen]) => Date.parse(seen) > cutoff));
  if (!tester.devices[deviceId] && Object.keys(tester.devices).length >= maxDevices) {
    return { state: "revoked", reason: "concurrent-device-limit", checkedAt, testerAccessId: tester.id, alias: tester.alias, accessRoundId: state.round.id };
  }
  tester.devices[deviceId] = checkedAt;
  return { state: "authenticated", testerAccessId: tester.id, alias: tester.alias, sessionExpiresAt: new Date(clock().getTime() + sessionMinutes * 60_000).toISOString(), accessRoundId: state.round.id, checkedAt };
}
export function revokeTester(state, id, clock = () => new Date()) {
  const tester = state.testers.find((item) => item.id === id);
  if (!tester) throw new Error("Tester not found.");
  tester.status = "revoked"; tester.revokedAt = nowIso(clock); tester.invitationHash = null; tester.devices = {};
  return tester;
}
export function resetInvitation(state, id, clock = () => new Date()) {
  const tester = state.testers.find((item) => item.id === id);
  if (!tester) throw new Error("Tester not found.");
  const token = randomBytes(32).toString("base64url");
  tester.status = "invited"; tester.invitationHash = hash(token); tester.invitedAt = nowIso(clock); tester.acceptedAt = null; tester.revokedAt = null; tester.devices = {};
  return { tester, token };
}
export const newDeviceId = () => randomUUID();
