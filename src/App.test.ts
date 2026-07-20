// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { countRemaining } from './App';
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
