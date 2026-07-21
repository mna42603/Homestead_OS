// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initializeContextAuthority } from './contextModel';
import { createLocalParticipant, initializeIdentityAuthority, upsertAccountSnapshot } from './identityModel';
import { createMembership } from './membershipModel';
import { MembershipManagement } from './MembershipManagement';

const owner = { id: 'owner-account', username: 'owner', display_name: 'Owner', role: 'owner', birth_date: null, sex: null, color: '#345678', permissions: { '*': 'manage' }, active: true, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' } as const;
const worker = { ...owner, id: 'worker-account', username: 'worker', display_name: 'Worker', role: 'employee' as const, permissions: {} };
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = ''; window.innerWidth = 390;
  initializeContextAuthority(localStorage); sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(owner)); initializeIdentityAuthority(localStorage); upsertAccountSnapshot(owner, localStorage);
  const helper = createLocalParticipant({ displayName: 'Seasonal Helper', type: 'volunteer' }, localStorage);
  createMembership({ participantId: helper.id, roles: ['worker'], actorId: owner.id }, localStorage);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); });

describe('mobile privacy-safe membership management', () => {
  it('keeps cached roster and history visible while disabling outage mutations', async () => {
    await act(async () => root.render(<MembershipManagement account={owner} accounts={[]} serviceAvailable={false}/>));
    expect(host.textContent).toContain('Cached safe view');
    expect(host.textContent).toContain('Seasonal Helper');
    expect(host.textContent).toContain('Existing assignments and history are preserved');
    expect([...host.querySelectorAll('button')].filter(button => button.textContent?.includes('Add')).every(button => button.disabled)).toBe(true);
    expect([...host.querySelectorAll('button')].every(button => Boolean(button.textContent?.trim() || button.getAttribute('aria-label')))).toBe(true);
    expect([...host.querySelectorAll('input,select')].every(control => Boolean(control.closest('label') || control.getAttribute('aria-label')))).toBe(true);
    expect(host.querySelector('.identity-management-grid')).toBeTruthy();
  });

  it('does not reveal the manager roster to an unauthorized workforce account', async () => {
    await act(async () => root.render(<MembershipManagement account={worker} accounts={[worker]} serviceAvailable={true}/>));
    expect(host.textContent).toContain('not authorized');
    expect(host.textContent).not.toContain('Seasonal Helper');
  });
});
