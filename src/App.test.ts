// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { countRemaining, moduleSettingsRoute, notificationPanelOpenForRouteChange, shouldCloseTransientDialogForKey, shouldFocusRouteContent, shouldRenderStandaloneAssetWorkspace, shouldShowStartup } from './App';
import { parseChores } from './choreStorage';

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

describe('module Settings routes', () => {
  it('keeps module scope and optional deep-linked section instead of falling back to Overview', () => {
    expect(moduleSettingsRoute('garden/settings')).toEqual({ scope: 'garden', section: undefined });
    expect(moduleSettingsRoute('livestock/settings/species')).toEqual({ scope: 'livestock', section: 'species' });
    expect(moduleSettingsRoute('property/settings/receipts')).toEqual({ scope: 'property', section: 'receipts' });
    expect(moduleSettingsRoute('garden')).toBeNull();
  });
});

describe('notification route synchronization', () => {
  it('closes a transient notification panel after navigation but preserves its state otherwise', () => {
    expect(notificationPanelOpenForRouteChange(true, true)).toBe(false);
    expect(notificationPanelOpenForRouteChange(true, false)).toBe(true);
  });
});

describe('transient dialog keyboard dismissal', () => {
  it('reserves Escape for dismissing the task composer', () => {
    expect(shouldCloseTransientDialogForKey('Escape')).toBe(true);
    expect(shouldCloseTransientDialogForKey('Enter')).toBe(false);
  });
});

describe('route focus synchronization', () => {
  it('focuses direct route changes without stealing focus from a Settings tab change', () => {
    expect(shouldFocusRouteContent(null, 'livestock/settings/species')).toBe(true);
    expect(shouldFocusRouteContent('overview', 'garden')).toBe(true);
    expect(shouldFocusRouteContent('livestock/settings', 'livestock/settings/species')).toBe(false);
  });
});

describe('Property workspace rendering', () => {
  it('keeps one asset workspace for restricted visitors while preserving manager access', () => {
    expect(shouldRenderStandaloneAssetWorkspace(null)).toBe(true);
    expect(shouldRenderStandaloneAssetWorkspace({ role: 'owner' })).toBe(true);
    expect(shouldRenderStandaloneAssetWorkspace({ role: 'parent' })).toBe(true);
    expect(shouldRenderStandaloneAssetWorkspace({ role: 'employee' })).toBe(false);
  });
});
