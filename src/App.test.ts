// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { countRemaining, deferredPageKey, isPrimaryNavigationRouteActive, isPropertyWorkspaceRoute, matchingNavigationDestinations, moduleSettingsRoute, notificationPanelOpenForRouteChange, searchQueryAfterKey, shouldCloseTransientDialogForKey, shouldFocusRouteContent, shouldScrollRouteToTop, shouldShowStartup } from './App';
import type { NavigationEligibility } from './navigationEligibility';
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

describe('primary navigation selection', () => {
  const setup = { moduleId: 'module.setup', route: 'setup/profile' } as NavigationEligibility;
  const livestock = { moduleId: 'module.livestock', route: 'livestock' } as NavigationEligibility;
  const garden = { moduleId: 'module.garden', route: 'garden' } as NavigationEligibility;

  it('uses one active-route rule for setup, record sub-routes, and module settings', () => {
    expect(isPrimaryNavigationRouteActive(setup, 'setup/backup')).toBe(true);
    expect(isPrimaryNavigationRouteActive(livestock, 'animal-profile')).toBe(true);
    expect(isPrimaryNavigationRouteActive(garden, 'garden/settings/methods')).toBe(true);
    expect(isPrimaryNavigationRouteActive(garden, 'property')).toBe(false);

    const primary = [
      { moduleId: 'module.shell', route: 'overview' }, { moduleId: 'module.setup', route: 'setup/profile' },
      { moduleId: 'module.tasks', route: 'tasks' }, { moduleId: 'module.calendar', route: 'calendar' },
      livestock, garden, { moduleId: 'module.property', route: 'property' }, { moduleId: 'module.weather', route: 'weather-history' },
    ] as NavigationEligibility[];
    [
      ['overview', 'module.shell'], ['setup/backup', 'module.setup'], ['tasks', 'module.tasks'], ['calendar', 'module.calendar'],
      ['animal-profile', 'module.livestock'], ['garden/settings/climate', 'module.garden'], ['property/settings/assets', 'module.property'], ['weather-history', 'module.weather'],
    ].forEach(([route, moduleId]) => {
      const selected = primary.filter((item) => isPrimaryNavigationRouteActive(item, route));
      expect(selected.map((item) => item.moduleId)).toEqual([moduleId]);
    });
  });
});
describe('notification route synchronization', () => {
  it('closes a transient notification panel after navigation but preserves its state otherwise', () => {
    expect(notificationPanelOpenForRouteChange(true, true)).toBe(false);
    expect(notificationPanelOpenForRouteChange(true, false)).toBe(true);
  });
});

describe('authorized destination search', () => {
  const destinations: NavigationEligibility[] = [
    { moduleId: 'module.tasks', route: 'tasks', label: 'Tasks', section: 'homestead', allowed: true, reason: 'enabled' },
    { moduleId: 'module.garden', route: 'garden', label: 'Garden', section: 'modules', allowed: false, reason: 'unauthorized' },
  ];

  it('only returns authorized destinations and leaves unmatched queries empty for an explanatory state', () => {
    expect(matchingNavigationDestinations(destinations, ' task ')).toEqual([destinations[0]]);
    expect(matchingNavigationDestinations(destinations, 'garden')).toEqual([]);
    expect(matchingNavigationDestinations(destinations, 'typography')).toEqual([]);
  });
});

describe('transient dialog keyboard dismissal', () => {
  it('reserves Escape for dismissing the task composer', () => {
    expect(shouldCloseTransientDialogForKey('Escape')).toBe(true);
    expect(shouldCloseTransientDialogForKey('Enter')).toBe(false);
  });
});

describe('search keyboard dismissal', () => {
  it('clears a local search query only for an unhandled Escape', () => {
    expect(searchQueryAfterKey('garden', 'Escape')).toBe('');
    expect(searchQueryAfterKey('garden', 'Escape', true)).toBe('garden');
    expect(searchQueryAfterKey('garden', 'Enter')).toBe('garden');
  });
});

describe('route focus synchronization', () => {
  it('focuses direct route changes without stealing focus from a Settings tab change', () => {
    expect(shouldFocusRouteContent(null, 'livestock/settings/species')).toBe(true);
    expect(shouldFocusRouteContent('overview', 'garden')).toBe(true);
    expect(shouldFocusRouteContent('livestock/settings', 'livestock/settings/species')).toBe(false);
  });
  it('keeps module Settings mounted across section hashes and leaves editor focus in charge of section deep links', () => {
    expect(deferredPageKey('livestock/settings/species')).toBe('livestock/settings');
    expect(deferredPageKey('livestock/settings/tracking')).toBe('livestock/settings');
    expect(deferredPageKey('garden/settings/areas')).toBe('garden/settings');
    expect(deferredPageKey('property/settings/locations')).toBe('property/settings');
    expect(deferredPageKey('livestock')).toBe('livestock');
    expect(shouldScrollRouteToTop(null, 'livestock/settings/species')).toBe(false);
    expect(shouldScrollRouteToTop('livestock', 'livestock/settings/species')).toBe(false);
    expect(shouldScrollRouteToTop('overview', 'garden/settings')).toBe(true);
    expect(shouldScrollRouteToTop('livestock/settings', 'livestock/settings/species')).toBe(false);
  });
});

describe('Property workspace rendering', () => {
  it('treats property tab hashes as the unified property workspace', () => {
    expect(isPropertyWorkspaceRoute('property')).toBe(true);
    expect(isPropertyWorkspaceRoute('property/assets')).toBe(true);
    expect(isPropertyWorkspaceRoute('property/expenses')).toBe(true);
    expect(isPropertyWorkspaceRoute('property/settings')).toBe(false);
  });
});
