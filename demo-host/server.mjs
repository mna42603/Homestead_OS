import { createServer } from "node:http";
import { appendFile, mkdir, readFile, stat } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { newDeviceId, readAccessState, redeemInvitation, resolveTesterSession, writeAccessState } from "./access-store.mjs";
import { FeedbackValidationError, MAX_FEEDBACK_BODY_BYTES, writeFeedbackRecord } from "./feedback-store.mjs";
import { createOwnerReviewHandler } from "./owner-review.mjs";

const root = process.env.DEMO_STATIC_ROOT || fileURLToPath(new URL("../dist-demo-hosted", import.meta.url));
const statePath = process.env.DEMO_ACCESS_STATE_PATH || fileURLToPath(new URL("./data/access-state.json", import.meta.url));
const logPath = process.env.DEMO_ACCESS_LOG_PATH || fileURLToPath(new URL("./data/access.log", import.meta.url));
const feedbackRoot = process.env.DEMO_FEEDBACK_PATH || fileURLToPath(new URL("./data/feedback", import.meta.url));
const port = Number(process.env.DEMO_GATEWAY_PORT || 8080);
const publicOrigin = process.env.DEMO_PUBLIC_ORIGIN || "";
const maxDevices = Number(process.env.DEMO_MAX_DEVICES || 2);
const sessionMinutes = Number(process.env.DEMO_SESSION_MINUTES || 60);
const identityHeader = (process.env.DEMO_IDENTITY_HEADER || "cf-access-authenticated-user-email").toLowerCase();
const assertionHeader = (process.env.DEMO_ASSERTION_HEADER || "cf-access-jwt-assertion").toLowerCase();
const ownerAllowlistPath = process.env.DEMO_OWNER_ALLOWLIST_PATH || "";
const ownerAuditPath = process.env.DEMO_OWNER_AUDIT_PATH || fileURLToPath(new URL("./data/owner-audit.log", import.meta.url));
const githubTokenPath = process.env.DEMO_GITHUB_TOKEN_PATH || "";
const githubLabels = process.env.DEMO_GITHUB_LABELS || "demo-feedback,needs-triage";
const mime = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".json":"application/json; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".ico":"image/x-icon", ".woff2":"font/woff2" };
const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

function json(response, status, value) {
  response.writeHead(status, { "content-type":"application/json; charset=utf-8", "cache-control":"no-store", "x-robots-tag":"noindex, nofollow, noarchive", "referrer-policy":"no-referrer" });
  response.end(JSON.stringify(value));
}
function cookie(request, name) {
  const found = String(request.headers.cookie || "").split(";").map((item)=>item.trim()).find((item)=>item.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}
async function audit(event) {
  await mkdir(dirname(logPath), { recursive:true });
  const safe = { at:new Date().toISOString(), testerAccessId:event.testerAccessId ?? null, action:event.action, result:event.result, path:event.path };
  await appendFile(logPath, JSON.stringify(safe) + "\n", { encoding:"utf8", mode:0o600 });
}
function identity(request) {
  const email = request.headers[identityHeader];
  const assertion = request.headers[assertionHeader];
  return typeof email === "string" && typeof assertion === "string" && assertion.length > 20 ? email : null;
}
function device(request, response) {
  let id = cookie(request, "__Host-homestead_demo_device");
  if (!id || !/^[a-f0-9-]{36}$/i.test(id)) {
    id = newDeviceId();
    response.setHeader("set-cookie", `__Host-homestead_demo_device=${encodeURIComponent(id)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=86400`);
  }
  return id;
}
function originAllowed(request) {
  if (!publicOrigin) return true;
  try { return new URL(publicOrigin).host === request.headers.host; } catch { return false; }
}

async function readJsonBody(request) {
  const declared = Number(request.headers["content-length"] || 0);
  if (declared > MAX_FEEDBACK_BODY_BYTES) {
    const error = new Error("Feedback body is too large.");
    error.code = "BODY_TOO_LARGE";
    throw error;
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_FEEDBACK_BODY_BYTES) {
      const error = new Error("Feedback body is too large.");
      error.code = "BODY_TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createFeedbackRateLimiter({ limit = 5, windowMs = 10 * 60_000 } = {}) {
  const attempts = new Map();
  return {
    allow(key, now = Date.now()) {
      const cutoff = now - windowMs;
      const current = (attempts.get(key) || []).filter((at) => at > cutoff);
      if (current.length >= limit) return false;
      current.push(now);
      attempts.set(key, current);
      return true;
    },
  };
}
async function serveStatic(pathname, response) {
  const requested = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const clean = normalize(requested).replace(/^(\.\.(\\|\/|$))+/, "");
  let file = join(root, clean);
  try {
    if (!(await stat(file)).isFile()) file = join(root, "index.html");
    const body = await readFile(file);
    const extension = extname(file);
    const immutable = file.includes(`${join(root, "assets")}`);
    response.writeHead(200, {
      "content-type": mime[extension] || "application/octet-stream",
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-store, max-age=0",
      "x-content-type-options":"nosniff", "x-frame-options":"DENY",
      ...(extension === ".html" ? { "content-security-policy":contentSecurityPolicy } : {}),
      "x-robots-tag":"noindex, nofollow, noarchive", "referrer-policy":"no-referrer",
      "permissions-policy":"camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    });
    response.end(body);
  } catch { json(response, 404, { error:"not-found" }); }
}

export function createDemoGateway() {
  const feedbackRateLimiter = createFeedbackRateLimiter();
  const ownerReview = createOwnerReviewHandler({ feedbackRoot, allowlistPath:ownerAllowlistPath, auditPath:ownerAuditPath, githubTokenPath, approvedLabels:githubLabels, sessionMinutes:30 });
  return createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://gateway.local");
    if (url.pathname === "/__demo/health") return json(response, 200, { status:"ok", build:process.env.DEMO_BUILD_ID || "development" });
    if (!originAllowed(request)) return json(response, 421, { error:"wrong-origin" });
    const email = identity(request);
    if (!email) { await audit({ action:"request", result:"unauthorized", path:url.pathname }); return json(response, 401, { state:"unauthenticated" }); }
    if (url.pathname.startsWith("/__owner")) return ownerReview(request, response, { identity:email });
    const deviceId = device(request, response);
    const state = await readAccessState(statePath);
    if (url.pathname.startsWith("/invite/")) {
      const result = redeemInvitation(state, url.pathname.slice(8), email);
      await writeAccessState(statePath, state);
      await audit({ testerAccessId:result.tester?.id, action:"invitation-redemption", result:result.ok?"accepted":result.reason, path:"/invite/:token" });
      if (!result.ok) return json(response, 403, { error:result.reason });
      response.writeHead(303, { location:"/", "cache-control":"no-store", "referrer-policy":"no-referrer" }); return response.end();
    }
    const session = resolveTesterSession(state, email, deviceId, { maxDevices, sessionMinutes });
    await writeAccessState(statePath, state);
    if (url.pathname === "/__demo/access/session") {
      await audit({ testerAccessId:session.testerAccessId, action:"session-check", result:session.state, path:url.pathname });
      return json(response, session.state === "authenticated" ? 200 : session.state === "unauthenticated" ? 401 : 403, session);
    }
    if (url.pathname === "/__demo/feedback") {
      if (request.method !== "POST") return json(response, 405, { error:"method-not-allowed" });
      if (session.state !== "authenticated") {
        await audit({ testerAccessId:session.testerAccessId, action:"feedback-submit", result:session.state, path:url.pathname });
        return json(response, session.state === "unauthenticated" ? 401 : 403, { state:session.state });
      }
      if (!feedbackRateLimiter.allow(session.testerAccessId)) {
        await audit({ testerAccessId:session.testerAccessId, action:"feedback-submit", result:"rate-limited", path:url.pathname });
        return json(response, 429, { error:"rate-limited" });
      }
      if (!String(request.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
        return json(response, 415, { error:"content-type-required" });
      }
      try {
        const payload = await readJsonBody(request);
        const saved = await writeFeedbackRecord(feedbackRoot, payload, session, { deploymentBuildId:process.env.DEMO_BUILD_ID || "development" });
        await audit({ testerAccessId:session.testerAccessId, action:"feedback-submit", result:"accepted", path:url.pathname });
        return json(response, 201, { feedbackId:saved.feedbackId, receivedAt:saved.receivedAt });
      } catch (error) {
        const tooLarge = error?.code === "BODY_TOO_LARGE";
        const invalid = error instanceof FeedbackValidationError || error instanceof SyntaxError;
        await audit({ testerAccessId:session.testerAccessId, action:"feedback-submit", result:tooLarge?"too-large":invalid?"invalid":"failed", path:url.pathname });
        return json(response, tooLarge ? 413 : invalid ? 400 : 500, { error:tooLarge?"too-large":invalid?"invalid-feedback":"feedback-store-failed" });
      }
    }
    if (session.state !== "authenticated") {
      await audit({ testerAccessId:session.testerAccessId, action:"static-request", result:session.state, path:url.pathname });
      return json(response, session.state === "unauthenticated" ? 401 : 403, { state:session.state });
    }
    if (!["GET","HEAD"].includes(request.method || "GET")) return json(response, 405, { error:"method-not-allowed" });
    await audit({ testerAccessId:session.testerAccessId, action:"static-request", result:"allowed", path:url.pathname.startsWith("/assets/")?"/assets/*":url.pathname });
    return serveStatic(url.pathname, response);
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) createDemoGateway().listen(port, "0.0.0.0", () => console.log(`Homestead demo gateway listening on ${port}`));
