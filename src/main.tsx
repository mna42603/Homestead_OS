import React from "react";
import { createRoot } from "react-dom/client";
import { UserAccountsPage } from "./UserAccountsPage";
import { App } from "./App";
import { installRandomUuidCompatibility } from "./browserCompatibility";
import { appRuntime } from "./demo/appMode";
import { DemoExperience } from "./demo/DemoExperience";
import { installDemoNetworkIsolation } from "./demo/demoNetwork";
import { installDemoStorage } from "./demo/demoStorage";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority } from "./settingsRegistry";
import { loadSessionAccount } from "./userAccounts";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { hasPendingLocalMutations } from "./localApi";
import { StartupRecovery } from "./StartupRecovery";
import "./styles.css";
import "./startup.css";
import "./themeFonts.css";
import "./gardenModalLayout.css";
import "./mobileInteractionContracts.css";
import "./gardenModalViewport.css";
import "./modulePageActions.css";
import "./homeschoolProfiles.css";
import "./inventory.css";

installRandomUuidCompatibility();

const demoStorage = appRuntime.isDemo ? installDemoStorage() : null;
let startupFailure = "";
if (appRuntime.isDemo) installDemoNetworkIsolation(
  window as unknown as Record<string, unknown>,
  true,
  appRuntime.isHostedDemo ? ["/__demo/access/session", "/__demo/feedback"] : [],
);

const root = createRoot(document.getElementById("root")!);
function render() {
  root.render(
    <React.StrictMode>
      {!demoStorage && !loadSessionAccount() ? <UserAccountsPage /> : startupFailure
        ? <StartupRecovery error={startupFailure} retry={start} />
        : demoStorage ? <DemoExperience storage={demoStorage}><App /></DemoExperience> : <App />}
    </React.StrictMode>,
  );
}

async function start() {
  startupFailure = "";
  try {
    if (appRuntime.isDemo) {
      initializeContextAuthority(localStorage);
      initializeSettingsAuthority(localStorage);
    } else if (loadSessionAccount()) {
      // Hydrate the authenticated scope before rendering or reading browser snapshots.
      await productionDataPlatform.start(localStorage);
    }
  } catch (error) {
    if (!loadSessionAccount()) window.location.hash = "#setup/users";
    else startupFailure = error instanceof Error ? error.message : "Startup data could not be verified.";
  }
  render();
}

if (!appRuntime.isDemo) {
  // The desktop host waits for queued authoritative writes before closing.
  (window as Window & { homesteadPrepareToClose?: () => Promise<boolean> }).homesteadPrepareToClose = async () => {
    await productionDataPlatform.flush();
    return !hasPendingLocalMutations();
  };
  const initialAccountId = loadSessionAccount()?.id ?? null;
  window.addEventListener("hearthland-auth-change", () => {
    if ((loadSessionAccount()?.id ?? null) !== initialAccountId) {
      // Unmount immediately; a fresh JS context cannot reuse another user's caches.
      root.render(<main role="status">Changing account…</main>);
      window.location.reload();
    }
  });
}

void start();
