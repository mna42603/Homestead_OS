// @vitest-environment jsdom
// Opt-in: the lifecycle harness supplies an isolated service and synthetic credentials.
import { expect, it, vi } from "vitest";
import { bootstrapOwner, bootstrapStatus, login, listAccounts } from "./userAccounts";
import { synchronizeAccountCache } from "./identityManagementModel";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority } from "./settingsRegistry";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { visibleParticipants } from "./participants";
import { createManualTask, completeTaskOccurrence } from "./taskOperations";
import { listTasks } from "./taskRepository";
import { getScheduleByTask } from "./scheduling";
import { DataPlatformClient } from "./dataPlatform";
import { createDailyWork, completeDailyWork, verifyDailyWork } from "./installedDailyWork";
import { exerciseInstalledLifecycles, verifyInstalledLifecycles } from "./installedLifecycleWork";
import { exerciseInstalledAccountSecurity } from "./installedAccountSecurity";
import { exerciseInstalledInventory, verifyInstalledInventory } from "./installedInventoryWork";
import { exerciseInstalledHomeschool, verifyInstalledHomeschool } from "./installedHomeschoolWork";

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const base = env.HOMESTEAD_ACCEPTANCE_URL;
it.skipIf(!base)("persists owner-created work and one completion in the installed service", async () => {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base!)) throw new Error("Acceptance requires an isolated loopback service.");
  const password = env.HOMESTEAD_ACCEPTANCE_PASSWORD;
  if (!password) throw new Error("Synthetic acceptance credentials are required.");
  const originalFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => originalFetch(new URL(path, base).href, init));
  try {
    localStorage.clear(); sessionStorage.clear();
    initializeContextAuthority(); initializeSettingsAuthority();
    const creating = env.HOMESTEAD_ACCEPTANCE_PHASE === "create";
    expect((await bootstrapStatus()).needs_owner).toBe(creating);
    const account = creating
      ? await bootstrapOwner({ username: "acceptance_owner", display_name: "Synthetic Owner", password, role: "owner" }, env.HOMESTEAD_BOOTSTRAP_TOKEN ?? "")
      : await login("acceptance_owner", password);
    await productionDataPlatform.start(localStorage);
    synchronizeAccountCache(await listAccounts(), account.id);
    const people = await visibleParticipants();
    expect(people.available).toBe(true);
    const owner = people.members.find(person => person.accountId === account.id)!;
    expect(owner).toBeDefined();
    const context = { actorId: account.id, participants: people.members, surface: "overview" as const };
    if (creating) {
      const task = createManualTask({ id: "acceptance-fence", title: "Synthetic fence inspection", done: false, workInstructions: "Check the north gate" }, context);
      expect(task.creatorId).toBe(owner.id);
      expect(completeTaskOccurrence(task.id, context).ok).toBe(true);
      createDailyWork(); completeDailyWork(context);
      await productionDataPlatform.flush();
      await exerciseInstalledLifecycles();
      await exerciseInstalledAccountSecurity(password);
      await exerciseInstalledInventory();
      await exerciseInstalledHomeschool(owner.id);
    }
    verifyInstalledLifecycles();
    await verifyInstalledInventory();
    verifyInstalledHomeschool();
    verifyDailyWork(owner.id);
    const tasks = listTasks().filter(task => task.source === "manual");
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ id: "acceptance-fence", done: true, workInstructions: "Check the north gate" });
    expect(tasks[0].completionHistory).toHaveLength(1);
    expect(tasks[0].completionHistory[0].completedById).toBe(owner.id);
    expect(getScheduleByTask(tasks[0].id)?.state).toBe("completed");
    expect(completeTaskOccurrence(tasks[0].id, context)).toMatchObject({ ok: false, code: "duplicate-completion" });
    await productionDataPlatform.flush();
    const diagnostics = await new DataPlatformClient().diagnostics();
    expect(diagnostics.integrity).toBe("ok");
    expect(diagnostics.historyMismatches).toBe(0);
  } finally { vi.unstubAllGlobals(); }
}, 60000);
