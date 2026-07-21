import type { ApplicationErrorCode, ClientIdentity, ContextIdentity, PermissionScope } from "./contracts";

export type PolicyRequest = {
  actorId: string;
  context: ContextIdentity;
  client: ClientIdentity;
  permission: PermissionScope;
  sensitiveAction: boolean;
  providerId: string | null;
};

export type PolicyDecision = { allowed: true } | { allowed: false; code: ApplicationErrorCode; reason: string };
export type ApplicationPolicy = { evaluate(request: PolicyRequest): PolicyDecision };

export type ApplicationPolicies = {
  authorization: ApplicationPolicy;
  moduleEnablement: ApplicationPolicy;
  externalConsent: ApplicationPolicy;
  sensitiveActionElevation: ApplicationPolicy;
  offlineSupport: ApplicationPolicy;
};

const allow: ApplicationPolicy = { evaluate: () => ({ allowed: true }) };
export const allowAllApplicationPolicies = (): ApplicationPolicies => ({
  authorization: allow,
  moduleEnablement: allow,
  externalConsent: allow,
  sensitiveActionElevation: allow,
  offlineSupport: allow,
});

export function evaluateApplicationPolicies(policies: ApplicationPolicies, request: PolicyRequest): PolicyDecision {
  const checks = [
    policies.authorization,
    policies.moduleEnablement,
    ...(request.providerId ? [policies.externalConsent] : []),
    ...(request.sensitiveAction ? [policies.sensitiveActionElevation] : []),
    ...(request.client.runtime === "offline-client" ? [policies.offlineSupport] : []),
  ];
  for (const policy of checks) {
    const decision = policy.evaluate(request);
    if (!decision.allowed) return decision;
  }
  return { allowed: true };
}
