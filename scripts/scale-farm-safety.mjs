import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';

const isolatedName = /^scale-[a-f0-9]{32}$/;
const forbiddenMarkers = [
  /(?:^|[\\/])(?:qa|uat|uat5|production|prod)(?:[\\/]|$)/i,
  /(?:^|[\\/])homestead os(?:[\\/]|$)/i,
  /(?:^|[\\/])volume1(?:[\\/]|$)/i,
];

export const normalizeFixturePath = value => resolve(String(value ?? '')).replaceAll('\\', '/');

export function fixtureDiskBudget(inspection) {
  const payloadBytes = Number(inspection?.payloadBytes ?? 0);
  const attachmentBytes = Number(inspection?.attachmentBytes ?? 0);
  return Math.max(2 * 1024 ** 3, (payloadBytes + attachmentBytes) * 12);
}

export function assertDiskPreflight({ availableBytes, requiredBytes }) {
  const available = Number(availableBytes);
  const required = Number(requiredBytes);
  if (!Number.isFinite(available) || !Number.isFinite(required) || required <= 0) {
    throw new Error('Disk preflight needs finite available and required byte counts.');
  }
  if (!(available > required)) {
    throw new Error('Insufficient disk space for the isolated fixture database, revisions, operations, and recovery copies.');
  }
  return { availableBytes: available, requiredBytes: required, ok: true };
}

function looksForbidden(path) {
  const normalized = normalizeFixturePath(path);
  return forbiddenMarkers.some(marker => marker.test(normalized) || marker.test(normalized + '/'));
}

function isInside(parent, child) {
  const root = normalizeFixturePath(parent);
  const target = normalizeFixturePath(child);
  return target === root || target.startsWith(root.endsWith('/') ? root : `${root}/`);
}

export function listExistingFixtureEntries(targetRoot) {
  if (!existsSync(targetRoot)) return [];
  const names = [];
  const walk = (directory, prefix = '') => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const relativeName = prefix ? `${prefix}/${entry.name}` : entry.name;
      names.push(relativeName.replaceAll('\\', '/'));
      if (entry.isDirectory()) walk(resolve(directory, entry.name), relativeName);
    }
  };
  walk(targetRoot);
  return names;
}

export function assertIsolatedFixtureTarget({
  repoRoot,
  targetRoot,
  dataDir = '',
  databaseUrl = '',
  existingEntries = [],
  fixtureConfig = null,
} = {}) {
  if (!repoRoot || !targetRoot) throw new Error('An isolated fixture root and repository root are required.');
  if (!isAbsolute(resolve(targetRoot))) throw new Error('The fixture output directory must be an absolute path.');
  const repo = normalizeFixturePath(repoRoot);
  const target = normalizeFixturePath(targetRoot);
  const relativeTarget = relative(repo, target).replaceAll('\\', '/');
  if (relativeTarget.startsWith('..') || relativeTarget === '' || relativeTarget.includes(`..${sep}`)) {
    throw new Error('Refusing to seed a directory outside the isolated artifacts fixture root.');
  }
  if (!/^artifacts\/scale-[a-f0-9]{32}$/.test(relativeTarget) || !isolatedName.test(basename(target))) {
    throw new Error('Fixture output must be a new isolated artifacts/scale-<id> directory.');
  }
  if (dirname(target).replaceAll('\\', '/') !== `${repo}/artifacts`) {
    throw new Error('Fixture output must stay inside the repository artifacts directory.');
  }
  if (looksForbidden(target) || looksForbidden(relativeTarget)) {
    throw new Error('Refusing to seed a production or QA data directory.');
  }
  if (dataDir) {
    const configured = normalizeFixturePath(dataDir);
    if (looksForbidden(configured) || (!isInside(target, configured) && (configured === target || isInside(configured, target) || isInside(target, configured)))) {
      throw new Error('Refusing to seed production or existing QA data.');
    }
    if (!isInside(target, configured) && configured !== target) {
      throw new Error('The configured data directory is outside the isolated fixture root.');
    }
  }
  if (databaseUrl && !String(databaseUrl).includes(':memory:')) {
    const databasePath = String(databaseUrl).replace(/^sqlite:/i, '').replace(/^\/\//, '');
    if (databasePath && looksForbidden(databasePath)) throw new Error('Refusing to seed a production or QA database.');
    if (databasePath && isAbsolute(databasePath) && !isInside(target, databasePath)) {
      throw new Error('Refusing to seed a database outside the isolated fixture root.');
    }
  }
  const entries = existingEntries.map(entry => String(entry).replaceAll('\\', '/'));
  if (entries.includes('seed-result.json') || entries.includes('private-login.json')) {
    throw new Error('Refusing to reseed an existing fixture or QA installation.');
  }
  if (entries.some(entry => /(^|\/)(qa|uat|production)[-_]/i.test(entry))) {
    throw new Error('Refusing to seed existing QA or production data.');
  }
  if (fixtureConfig) {
    if (fixtureConfig.syntheticOnly !== true) throw new Error('Only synthetic isolated fixtures may be seeded.');
    if (fixtureConfig.queryCopyOf) throw new Error('Refusing to seed a copied QA query fixture.');
  }
  if (existsSync(target) && !statSync(target).isDirectory()) {
    throw new Error('The fixture output path is not a directory.');
  }
  return { repoRoot: repo, targetRoot: target, relativeTarget, isolated: true };
}
