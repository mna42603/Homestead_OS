import { loadIdentity } from "./identityModel";

export function learnerDisplayName(participantId: string) {
  return loadIdentity().participants[participantId]?.displayName ?? "Unavailable learner";
}
