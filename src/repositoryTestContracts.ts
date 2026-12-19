import { expect, it } from "vitest";

type Identifiable = { id: string };

export type RepositoryLifecycleContract<T extends Identifiable> = {
  name: string;
  create: () => T;
  get: (id: string) => T | null;
  listActive: () => T[];
  listArchived: () => T[];
  archive: (id: string) => unknown;
  restore: (id: string) => unknown;
  remove: (id: string) => { ok: boolean };
};

export type IdempotentMigrationContract<T> = {
  run: () => T;
  snapshot: () => unknown;
};

/**
 * Defines the non-destructive lifecycle every archive-capable repository must
 * preserve. Domain-specific tests still own validation, history, and permission
 * details; this contract keeps the common observable behavior consistent.
 */
export function defineRepositoryLifecycleContract<T extends Identifiable>(contract: RepositoryLifecycleContract<T>) {
  it(`${contract.name} keeps records reachable through archive and restore before deletion`, () => {
    const created = contract.create();
    expect(contract.get(created.id)).toMatchObject({ id: created.id });
    expect(contract.listActive().some((record) => record.id === created.id)).toBe(true);

    contract.archive(created.id);
    expect(contract.get(created.id)).toMatchObject({ id: created.id });
    expect(contract.listActive().some((record) => record.id === created.id)).toBe(false);
    expect(contract.listArchived().some((record) => record.id === created.id)).toBe(true);

    contract.restore(created.id);
    expect(contract.listActive().some((record) => record.id === created.id)).toBe(true);
    expect(contract.listArchived().some((record) => record.id === created.id)).toBe(false);
    expect(contract.remove(created.id)).toMatchObject({ ok: true });
    expect(contract.get(created.id)).toBeNull();
  });
}

/** Runs a migration twice and proves the persisted authority is stable on replay. */
export function expectIdempotentMigration<T>(contract: IdempotentMigrationContract<T>) {
  const first = contract.run();
  const persisted = contract.snapshot();
  const second = contract.run();
  expect(contract.snapshot()).toEqual(persisted);
  return { first, second };
}