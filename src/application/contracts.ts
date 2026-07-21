export const APPLICATION_CONTRACT_VERSION = "application.v1" as const;

export type RuntimeKind = "production-api" | "desktop" | "browser-demo" | "test" | "offline-client";
export type RecordVersion = string;

export type ActorIdentity = {
  accountId: string;
  participantId: string;
};

export type ContextIdentity = {
  installationId: string;
  farmContextId: string;
  propertyId?: string;
  businessId?: string;
};

export type ClientIdentity = {
  clientId: string;
  deviceId: string | null;
  runtime: RuntimeKind;
};

export type CommandEnvelope<Name extends string, Payload> = {
  schemaVersion: typeof APPLICATION_CONTRACT_VERSION;
  commandName: Name;
  operationId: string;
  idempotencyKey: string;
  actor: ActorIdentity;
  context: ContextIdentity;
  client: ClientIdentity;
  recordId: string | null;
  expectedVersion: RecordVersion | null;
  correlationId: string;
  causationId: string | null;
  requestedAt: string;
  payload: Payload;
};

export type PermissionScope = {
  capabilityId: string;
  action: "view" | "participate" | "create" | "update" | "delete" | "manage";
  recordType?: string;
  recordId?: string;
};

export type SortTerm = { field: string; direction: "asc" | "desc" };
export type PageRequest = { cursor: string | null; limit: number };
export type Freshness = { mode: "authoritative" | "allow-stale"; maxAgeSeconds?: number };

export type QueryEnvelope<Name extends string, Filter> = {
  schemaVersion: typeof APPLICATION_CONTRACT_VERSION;
  queryName: Name;
  queryId: string;
  actor: ActorIdentity;
  context: ContextIdentity;
  client: ClientIdentity;
  permissionScope: PermissionScope;
  filter: Filter;
  sort: SortTerm[];
  page: PageRequest;
  projection: string[];
  freshness: Freshness;
  requestedAt: string;
};

export type ApplicationErrorCode =
  | "validation.failed"
  | "authorization.denied"
  | "context.denied"
  | "record.not-found"
  | "record.conflict"
  | "record.stale-version"
  | "operation.duplicate"
  | "service.unavailable"
  | "storage.failed"
  | "migration.required"
  | "offline.unsupported"
  | "consent.provider-required"
  | "elevation.required";

export type ApplicationError = {
  schemaVersion: typeof APPLICATION_CONTRACT_VERSION;
  code: ApplicationErrorCode;
  message: string;
  retryable: boolean;
  fieldErrors: Record<string, string>;
  details: Record<string, string | number | boolean | null>;
  correlationId: string;
};

export type ResultMeta = {
  operationId: string;
  correlationId: string;
  recordVersion: RecordVersion | null;
  servedAt: string;
  source: RuntimeKind;
  replayed: boolean;
};

export type ApplicationResult<T> =
  | { ok: true; value: T; meta: ResultMeta }
  | { ok: false; error: ApplicationError };

export type Page<T> = {
  items: T[];
  nextCursor: string | null;
  total: number | null;
};

export type AdapterCompatibility = {
  adapterId: string;
  contractVersion: typeof APPLICATION_CONTRACT_VERSION;
  runtime: RuntimeKind;
  commands: readonly string[];
  queries: readonly string[];
  supportsOffline: boolean;
};

export function applicationError(
  code: ApplicationErrorCode,
  message: string,
  correlationId: string,
  options: Partial<Pick<ApplicationError, "retryable" | "fieldErrors" | "details">> = {},
): ApplicationError {
  return {
    schemaVersion: APPLICATION_CONTRACT_VERSION,
    code,
    message,
    retryable: options.retryable ?? false,
    fieldErrors: options.fieldErrors ?? {},
    details: options.details ?? {},
    correlationId,
  };
}

function missing(value: string | null | undefined) { return !value || !value.trim(); }

export function validateCommandEnvelope(command: CommandEnvelope<string, unknown>): ApplicationError | null {
  const fields: Record<string, string> = {};
  if (command.schemaVersion !== APPLICATION_CONTRACT_VERSION) fields.schemaVersion = "Unsupported application contract version.";
  if (missing(command.commandName)) fields.commandName = "Command name is required.";
  if (missing(command.operationId)) fields.operationId = "Operation ID is required.";
  if (missing(command.idempotencyKey)) fields.idempotencyKey = "Idempotency key is required.";
  if (missing(command.actor.accountId)) fields["actor.accountId"] = "Authenticated account ID is required.";
  if (missing(command.actor.participantId)) fields["actor.participantId"] = "Acting participant ID is required.";
  if (missing(command.context.installationId)) fields["context.installationId"] = "Installation ID is required.";
  if (missing(command.context.farmContextId)) fields["context.farmContextId"] = "Farm context ID is required.";
  if (missing(command.client.clientId)) fields["client.clientId"] = "Client ID is required.";
  if (missing(command.correlationId)) fields.correlationId = "Correlation ID is required.";
  if (Number.isNaN(Date.parse(command.requestedAt))) fields.requestedAt = "Requested timestamp must be ISO-compatible.";
  return Object.keys(fields).length
    ? applicationError("validation.failed", "The command envelope is invalid.", command.correlationId || command.operationId || "unknown", { fieldErrors: fields })
    : null;
}

export function validateQueryEnvelope(query: QueryEnvelope<string, unknown>): ApplicationError | null {
  const fields: Record<string, string> = {};
  if (query.schemaVersion !== APPLICATION_CONTRACT_VERSION) fields.schemaVersion = "Unsupported application contract version.";
  if (missing(query.queryName)) fields.queryName = "Query name is required.";
  if (missing(query.queryId)) fields.queryId = "Query ID is required.";
  if (missing(query.actor.accountId)) fields["actor.accountId"] = "Authenticated account ID is required.";
  if (missing(query.actor.participantId)) fields["actor.participantId"] = "Acting participant ID is required.";
  if (missing(query.context.installationId)) fields["context.installationId"] = "Installation ID is required.";
  if (missing(query.context.farmContextId)) fields["context.farmContextId"] = "Farm context ID is required.";
  if (missing(query.permissionScope.capabilityId)) fields["permissionScope.capabilityId"] = "Capability ID is required.";
  if (!Number.isInteger(query.page.limit) || query.page.limit < 1 || query.page.limit > 200) fields["page.limit"] = "Page limit must be between 1 and 200.";
  if (Number.isNaN(Date.parse(query.requestedAt))) fields.requestedAt = "Requested timestamp must be ISO-compatible.";
  return Object.keys(fields).length
    ? applicationError("validation.failed", "The query envelope is invalid.", query.queryId || "unknown", { fieldErrors: fields })
    : null;
}

export function assertAdapterCompatibility(adapter: AdapterCompatibility, requiredCommands: string[], requiredQueries: string[]) {
  if (adapter.contractVersion !== APPLICATION_CONTRACT_VERSION) throw new Error(`${adapter.adapterId} uses an incompatible contract version.`);
  const missingCommands = requiredCommands.filter(name => !adapter.commands.includes(name));
  const missingQueries = requiredQueries.filter(name => !adapter.queries.includes(name));
  if (missingCommands.length || missingQueries.length) throw new Error(`${adapter.adapterId} is missing commands [${missingCommands.join(", ")}] or queries [${missingQueries.join(", ")}].`);
  return adapter;
}
