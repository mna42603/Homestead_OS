// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App, countRemaining, shouldShowStartup } from './App';
import { parseChores } from './choreStorage';
import { applyOnboardingModules, saveOnboardingProgress } from './onboardingFlow';
import { initializeContextAuthority } from './contextModel';
import { getSetupReadiness, updateSettingsConfiguration, updateSetupReadiness } from './settingsRegistry';

describe('countRemaining', () => {
  it('counts only unfinished chores', () => {
    expect(countRemaining([
      { id: 1, title: 'Done', detail: '', time: '', done: true, tone: 'sage' },
      { id: 2, title: 'Open', detail: '', time: '', done: false, tone: 'gold' },
    ])).toBe(1);
  });
});

describe('parseChores', () => {
  it('accepts valid locally stored chores', () => {
    const stored = '[{"id":1,"title":"Feed hens","detail":"Poultry","time":"Today","done":false,"tone":"gold"}]';
    expect(parseChores(stored)?.[0]?.title).toBe('Feed hens');
  });

  it('rejects corrupted or invalid local data', () => {
    expect(parseChores('{broken')).toBeNull();
    expect(parseChores('[{"id":"unsafe"}]')).toBeNull();
  });
});

describe('shouldShowStartup', () => {
  it('only shows startup when the app has no explicit route', () => {
    expect(shouldShowStartup('')).toBe(true);
    expect(shouldShowStartup('#garden')).toBe(false);
    expect(shouldShowStartup('#sales-ad')).toBe(false);
  });
});
describe('incomplete onboarding shell', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
    window.location.hash = '#garden';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
    localStorage.clear();
    sessionStorage.clear();
  });

  it('redirects a normal route to setup and exposes only setup navigation', async () => {
    await act(async () => { root.render(createElement(App)); });
    await act(async () => { await new Promise((resolve) => window.setTimeout(resolve, 0)); });

    expect(window.location.hash).toBe('#setup/profile');
    const navigation = host.querySelector('[aria-label="Main navigation"]');
    expect(navigation?.textContent).toContain('Homestead setup');
    expect(navigation?.textContent).not.toContain('Garden');
    expect(navigation?.textContent).not.toContain('Livestock');
    expect(navigation?.textContent).not.toContain('Property');
    expect(host.textContent).toContain('Finish setup to unlock your homestead.');
    expect(host.querySelector('[aria-label="Search"]')).toBeNull();
  });
});
describe('onboarding completion transition', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = '';
    window.location.hash = '#setup/profile';
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear();
  });

  it('updates the shell after Finish setup without requiring a restart', async () => {
    await act(async () => { root.render(createElement(App)); });
    expect(host.textContent).toContain('Finish setup to unlock your homestead.');
    await act(async () => {
      saveOnboardingProgress({ version: 1, completed: [true, true, true], currentStep: 2 }, localStorage);
      window.location.hash = '#overview';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(host.textContent).not.toContain('Finish setup to unlock your homestead.');
    expect(host.querySelector('[aria-label="Search"]')).not.toBeNull();
  });
});

describe('onboarding module navigation', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = '';
    initializeContextAuthority(localStorage);
    applyOnboardingModules(['garden'], localStorage);
    saveOnboardingProgress({ version: 1, completed: [true, true, true], currentStep: 2 }, localStorage);
    window.location.hash = '#overview';
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear();
  });

  it('shows only selected ready modules in desktop and mobile navigation after Finish setup', async () => {
    await act(async () => { root.render(createElement(App)); });
    for (const navigation of [host.querySelector('[aria-label="Main navigation"]'), host.querySelector('[aria-label="Mobile navigation"]')]) {
      expect(navigation?.textContent).toContain('Garden');
      expect(navigation?.textContent).not.toContain('Livestock');
      expect(navigation?.textContent).not.toContain('Property');
      expect(navigation?.textContent).not.toContain('Weather');
      expect(navigation?.textContent).not.toContain('Farm business');
      expect(navigation?.textContent).not.toContain('Homeschool');
    }
  });
});
describe('shell truthfulness', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = ''; initializeContextAuthority(localStorage); saveOnboardingProgress({ version: 1, completed: [true, true, true], currentStep: 2 }, localStorage); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
  afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear(); });
  it('shows an honest recovery state instead of falling through unknown routes to the dashboard', async () => { window.location.hash = '#missing-route'; await act(async () => root.render(createElement(App))); expect(host.textContent).toContain('That page is not available'); expect(host.querySelector<HTMLAnchorElement>('a[href="#overview"]')).not.toBeNull(); });
});

describe('module Settings routes', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = '';
    initializeContextAuthority(localStorage);
    saveOnboardingProgress({ version: 1, completed: [true, true, true], currentStep: 2 }, localStorage);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear();
  });

  it.each([
    ['garden/settings', 'Garden settings'],
    ['livestock/settings', 'Livestock settings'],
    ['property/settings', 'Property & Equipment settings'],
  ])('opens %s in the intended collapsed readiness view', async (route, title) => {
    window.location.hash = '#' + route;
    await act(async () => { root.render(createElement(App)); });
    expect(host.textContent).toContain(title);
    expect(host.textContent).toContain('Readiness overview');
    expect(host.querySelector('select')).toBeNull();
    const openConfiguration = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.includes('Configuration'));
    expect(openConfiguration).toBeTruthy();
    await act(async () => openConfiguration!.click());
    expect(host.textContent).toContain('Configuration');
  });

  it('keeps module Settings tabs in the hash for reloadable deep links', async () => {
    window.location.hash = '#livestock/settings/species';
    await act(async () => { root.render(createElement(App)); });
    expect(host.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')?.textContent).toContain('Species & breeds');
    const tracking = [...host.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((tab) => tab.textContent === 'Tracking & groups')!;
    await act(async () => tracking.click());
    expect(window.location.hash).toBe('#livestock/settings/tracking');
  });

  it('hides notifications until the notification center is available', async () => {
    window.location.hash = '#garden';
    await act(async () => { root.render(createElement(App)); });
    expect(host.querySelector('[aria-label="Notifications"]')).toBeNull();
  });
});

describe('module Settings route guards', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = '';
    initializeContextAuthority(localStorage);
    saveOnboardingProgress({ version: 1, completed: [true, true, true], currentStep: 2 }, localStorage);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear();
  });

  it('keeps module readiness through disable/re-enable and exposes the route once enabled again', async () => {
    updateSetupReadiness('module-settings:garden:getting-started', 'not-needed', localStorage);
    updateSettingsConfiguration({ modules: { 'module.garden': false } }, localStorage);
    window.location.hash = '#garden/settings';
    await act(async () => { root.render(createElement(App)); });
    expect(host.textContent).toContain('Garden is not currently available');
    expect(host.textContent).toContain('Historical records remain preserved');

    await act(async () => { updateSettingsConfiguration({ modules: { 'module.garden': true } }, localStorage); });
    expect(host.textContent).toContain('Garden settings');
    expect(host.textContent).toContain('Not needed');
    expect(getSetupReadiness('module-settings:garden:getting-started', localStorage)?.status).toBe('not-needed');
  });

  it('shows an explanatory state for an unauthorized module Settings deep link', async () => {
    sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify({ id: 'restricted-worker', username: 'worker', display_name: 'Worker', role: 'employee', birth_date: null, sex: null, color: '#345678', permissions: {}, active: true, created_at: '2026-01-01', updated_at: '2026-01-01' }));
    window.location.hash = '#livestock/settings';
    await act(async () => { root.render(createElement(App)); });
    expect(host.textContent).toContain('Livestock is not currently available');
    expect(host.textContent).toContain('current participant permissions do not include this module');
    expect(host.querySelector('[data-settings-scope="livestock"]')).toBeNull();
  });
});