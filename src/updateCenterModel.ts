export type UpdateCenterState =
  | "current" | "eligible-update" | "renewal-required" | "unknown-offline"
  | "stale-manifest" | "local-version-newer" | "unsupported-platform"
  | "backup-required" | "ready" | "deferred" | "restart-required" | "recovered-failure";

export type ReleaseChange = {
  version: string;
  category: "feature" | "fix" | "security" | "privacy" | "migration" | "configuration" | "provider" | "deprecation" | "limitation" | "platform";
  summary: string;
  modules: string[];
};

export type Release = {
  version: string;
  publishedAt: string;
  channel: "stable";
  platform: "windows";
  architecture: "x64";
  schemaVersion: number;
  packageSha256: string;
  manifestFreshUntil: string;
  withdrawn?: boolean;
  requiresBackup?: boolean;
  requiresRestart?: boolean;
  changes: ReleaseChange[];
};

export type InstalledRelease = {
  version: string;
  build: string;
  schemaVersion: number;
  platform: "windows";
  architecture: "x64";
  channel: "stable";
};

export type UpdateView = {
  state: UpdateCenterState;
  status: string;
  dataAccessGuarantee: string;
  target: Release | null;
  skippedVersions: string[];
  changes: ReleaseChange[];
};

const compareVersion = (left: string, right: string) => {
  const a = left.split(".").map(Number), b = right.split(".").map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
};

export function cumulativeReleaseDelta(installedVersion: string, targetVersion: string, releases: Release[]) {
  const selected = releases
    .filter(release => compareVersion(release.version, installedVersion) > 0 && compareVersion(release.version, targetVersion) <= 0)
    .sort((left, right) => compareVersion(left.version, right.version));
  return { skippedVersions: selected.slice(0, -1).map(release => release.version), changes: selected.flatMap(release => release.changes) };
}

export function deriveUpdateView(installed: InstalledRelease, releases: Release[], coverageEndsAt: string | undefined, now = new Date()): UpdateView {
  const dataAccessGuarantee = "Local data, backup, export, restore, and recovery remain available regardless of update coverage.";
  if (!releases.length) return { state: "unknown-offline", status: "No fresh authorized release manifest is available. Homestead OS cannot claim that it is up to date.", dataAccessGuarantee, target: null, skippedVersions: [], changes: [] };
  const target = [...releases].sort((left, right) => compareVersion(right.version, left.version))[0];
  const delta = cumulativeReleaseDelta(installed.version, target.version, releases);
  if (target.withdrawn) return { state: "stale-manifest", status: "The newest signed manifest is withdrawn. Do not download, import, or install it.", dataAccessGuarantee, target, ...delta };
  if (target.channel !== installed.channel || target.platform !== installed.platform || target.architecture !== installed.architecture || target.schemaVersion < installed.schemaVersion) return { state: "unsupported-platform", status: "The signed release is incompatible with this Windows x64 installation or data schema.", dataAccessGuarantee, target, ...delta };
  if (new Date(target.manifestFreshUntil) < now) return { state: "stale-manifest", status: "The signed release manifest is stale. Check an independently consented source or import a newer signed manifest.", dataAccessGuarantee, target, ...delta };
  const comparison = compareVersion(installed.version, target.version);
  if (comparison > 0) return { state: "local-version-newer", status: "This installation is newer than the authorized manifest. No downgrade is offered.", dataAccessGuarantee, target, ...delta };
  if (comparison === 0) return { state: "current", status: "This installed version matches a fresh authorized release manifest.", dataAccessGuarantee, target, ...delta };
  if (coverageEndsAt && new Date(target.publishedAt) > new Date(coverageEndsAt)) return { state: "renewal-required", status: "A compatible release is available, but it was published after the signed update-coverage end date.", dataAccessGuarantee, target, ...delta };
  if (target.requiresBackup) return { state: "backup-required", status: "A compatible release is available. Create and verify a backup before owner-authorized staging.", dataAccessGuarantee, target, ...delta };
  if (target.requiresRestart) return { state: "restart-required", status: "A compatible release is ready after owner-authorized staging and a planned restart.", dataAccessGuarantee, target, ...delta };
  return { state: "eligible-update", status: "A compatible signed release is eligible for owner-authorized download or offline import.", dataAccessGuarantee, target, ...delta };
}
