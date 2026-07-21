import { permissionFor, type UserAccount } from "./userAccounts";

export class SettingsAuthorizationError extends Error {
  readonly code = "forbidden";
  constructor() {
    super("The current participant does not have permission to manage Homestead Settings.");
    this.name = "SettingsAuthorizationError";
  }
}

export function canManageSettings(account: UserAccount | null) {
  // A missing session is the local bootstrap/demo state. Once an account exists,
  // settings management requires the shared policy's manage level.
  return account === null || permissionFor(account, "setup") === "manage";
}

export function assertCanManageSettings(account: UserAccount | null) {
  if (!canManageSettings(account)) throw new SettingsAuthorizationError();
}
