import { readFile } from "node:fs/promises";

export const DEMO_FEEDBACK_REPOSITORY = "mna42603/Homestead_OS";
const allowedRepository = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const cleanLabel = (value) => String(value ?? "").trim().slice(0, 50);

export async function readGithubIssueToken(path) {
  if (!path) throw new Error("GitHub issue token is not configured.");
  const token = (await readFile(path, "utf8")).trim();
  if (token.length < 20 || /\s/.test(token)) throw new Error("GitHub issue token is invalid.");
  return token;
}

export function parseApprovedLabels(value) {
  return new Set(String(value || "demo-feedback,needs-triage").split(",").map(cleanLabel).filter((label) => /^[\w .:/-]+$/.test(label)));
}

function marker(feedbackId) {
  return `<!-- homestead-demo-feedback:${feedbackId} -->`;
}

export function createGithubIssuePublisher({
  repository = DEMO_FEEDBACK_REPOSITORY,
  tokenPath,
  approvedLabels = parseApprovedLabels(),
  fetchImpl = globalThis.fetch,
  tokenLoader = readGithubIssueToken,
} = {}) {
  if (repository !== DEMO_FEEDBACK_REPOSITORY || !allowedRepository.test(repository)) throw new Error("GitHub repository is not approved.");
  const endpoint = `https://api.github.com/repos/${repository}`;
  async function request(path, init = {}) {
    const token = await tokenLoader(tokenPath);
    let response;
    try {
      response = await fetchImpl(endpoint + path, {
        ...init,
        headers: { accept:"application/vnd.github+json", authorization:`Bearer ${token}`, "content-type":"application/json", "x-github-api-version":"2022-11-28" },
      });
    } catch {
      throw new Error("GitHub issue service is unavailable.");
    }
    if (!response.ok) throw new Error(`GitHub issue service returned ${response.status}.`);
    return response.status === 204 ? null : response.json();
  }
  return {
    async publish(feedbackId, draft) {
      if (!/^FB-[A-Z0-9-]+$/i.test(feedbackId)) throw new Error("Feedback ID is invalid.");
      const labels = (draft.labels ?? []).filter((label) => approvedLabels.has(label));
      const provenance = marker(feedbackId);
      if (!String(draft.body).includes(provenance)) throw new Error("Issue draft is missing its provenance marker.");
      const query = encodeURIComponent(`repo:${repository} is:issue in:body "${provenance}"`);
      const searchToken = await tokenLoader(tokenPath);
      let search;
      try {
        search = await fetchImpl(`https://api.github.com/search/issues?q=${query}`, { headers:{ accept:"application/vnd.github+json", authorization:`Bearer ${searchToken}`, "x-github-api-version":"2022-11-28" } });
      } catch { throw new Error("GitHub issue service is unavailable."); }
      if (!search.ok) throw new Error(`GitHub issue service returned ${search.status}.`);
      const matches = (await search.json()).items ?? [];
      const existing = matches.find((item) => item.repository_url?.endsWith(`/repos/${repository}`) || item.html_url?.startsWith(`https://github.com/${repository}/issues/`));
      const payload = JSON.stringify({ title:String(draft.title).slice(0,240), body:String(draft.body).slice(0,60000), labels });
      const issue = existing
        ? await request(`/issues/${existing.number}`, { method:"PATCH", body:payload })
        : await request("/issues", { method:"POST", body:payload });
      return { number:issue.number, url:issue.html_url, disposition:existing ? "updated" : "created" };
    },
  };
}
