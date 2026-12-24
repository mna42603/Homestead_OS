import assert from 'node:assert/strict';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, basename, join } from 'node:path';

export async function scaleClient(profile = 'smoke') {
  assert.ok(['smoke', '100k', '1m', 'large', 'stress'].includes(profile));
  const repo = await realpath(process.cwd());
  const read = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  const current = process.env.HOMESTEAD_SCALE_ROOT ? { run: process.env.HOMESTEAD_SCALE_ROOT } : await read(join(repo, `artifacts/current-scale-${profile}.json`));
  const root = await realpath(current.run);
  assert.equal(dirname(root), join(repo, 'artifacts'));
  assert.match(basename(root), /^scale-[a-f0-9]{32}$/);
  const fixture = await read(join(root, 'fixture.json'));
  assert.equal(fixture.syntheticOnly, true);
  assert.equal(fixture.profile, profile);
  assert.match(fixture.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  const login = await read(join(root, 'private-login.json'));
  assert.equal(login.url, fixture.url);
  async function request(token, endpoint, input) {
    assert.ok(endpoint.startsWith('/api/') && !endpoint.includes('://'));
    return fetch(fixture.url + endpoint, { redirect: 'error', method: input === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(input === undefined ? {} : { body: JSON.stringify(input) }) });
  }
  async function api(token, endpoint, input, expected = 200) {
    const response = await request(token, endpoint, input);
    assert.ok([expected].flat().includes(response.status), `${endpoint.split('?')[0]} returned ${response.status}; expected ${expected}`);
    return response.status === 204 ? null : response.json();
  }
  const signIn = (username = login.username, password = login.password) => api(null, '/api/auth/login', { username, password });
  const owner = await signIn();
  const context = await api(owner.token, '/api/data/context');
  const elevate = () => api(owner.token, '/api/auth/elevate', { password: login.password });
  return { root, profile, api, request, signIn, owner, context, elevate };
}
