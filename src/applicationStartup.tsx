import React, { Suspense } from "react";
import type { Root } from "react-dom/client";
import { UserAccountsPage } from "./UserAccountsPage";
import { App } from "./App";

import { appRuntime } from "./demo/appMode";
import { DemoExperience } from "./demo/DemoExperience";
import { installDemoNetworkIsolation } from "./demo/demoNetwork";
import { installDemoStorage } from "./demo/demoStorage";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority, loadSettings, SETTINGS_STORAGE_KEY } from "./settingsRegistry";
import { loadSessionAccount } from "./userAccounts";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { hasPendingLocalMutations } from "./localApi";
import { isTransientBackendFailure } from "./startupCompatibility";
import { StartupRecovery } from "./StartupRecovery";
import { StartupReconnect } from "./StartupReconnect";
import { migrateBrowserConsentsIfNeeded, resetProviderConsentCache } from "./providerConsent";
import { activeFarmContextId } from "./contextModel";
import "./styles.css";
import "./startup.css";
import "./themeFonts.css";
import "./gardenModalLayout.css";
import "./mobileInteractionContracts.css";
import "./gardenModalViewport.css";
import "./modulePageActions.css";
import "./homeschoolProfiles.css";
import "./inventory.css";
import "./havenCreek.css";
import "./gardenHavenLayout.css";

export function mountApplication(root: Root) {
  const demoStorage = appRuntime.isDemo ? installDemoStorage() : null;
  let startupFailure = "";
  let reconnecting = false;
  if (appRuntime.isDemo) installDemoNetworkIsolation(
    window as unknown as Record<string, unknown>,
    true,
    appRuntime.isHostedDemo ? ["/__demo/access/session", "/__demo/feedback"] : [],
  );


  function render() {
    root.render(
      <React.StrictMode>
        {!demoStorage && !loadSessionAccount() ? <UserAccountsPage /> : reconnecting
          ? <StartupReconnect retry={start} />
          : startupFailure
          ? <StartupRecovery error={startupFailure} retry={start} />
          : demoStorage ? <DemoExperience storage={demoStorage}><App /></DemoExperience> : <Suspense fallback={<main role="status">Loading this page’s records...</main>}><App /></Suspense>}
      </React.StrictMode>,
    );
  }

  async function start() {
    startupFailure = "";
    reconnecting = false;
    try {
      if (appRuntime.isDemo) {
        initializeContextAuthority(localStorage);
        initializeSettingsAuthority(localStorage);
        const settings = loadSettings(localStorage);
        const species = settings.capabilities["capability.enabled-species"]?.value;
        if (!Array.isArray(species) || species.length === 0) {
          settings.capabilities["capability.enabled-species"] = { enabled: true, value: ["sheep", "goats", "chickens"] };
          settings.capabilities["capability.poultry-records"] = { enabled: true, value: true };
          localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
        }
      } else if (loadSessionAccount()) {
        // Hydrate the authenticated scope before rendering or reading browser snapshots.
        try {
          await productionDataPlatform.start(localStorage);
          const account = loadSessionAccount();
          await migrateBrowserConsentsIfNeeded(localStorage, undefined, {
            actorId: account?.id ?? "local-owner",
            farmContextId: activeFarmContextId(localStorage),
          });
        } catch (error) {
          if (!isTransientBackendFailure(error)) throw error;
          resetProviderConsentCache();
          reconnecting = true;
        }
      }
    } catch (error) {
      if (!loadSessionAccount()) window.location.hash = "#setup/users";
      else if (isTransientBackendFailure(error)) {
        resetProviderConsentCache();
        reconnecting = true;
      } else startupFailure = error instanceof Error ? error.message : "Startup data could not be verified.";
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
        productionDataPlatform.discardCachedFarm();
        root.render(<main role="status">Changing account…</main>);
        window.location.reload();
      }
    });
  }

  void start();
}
