import React from "react";
import { createRoot } from "react-dom/client";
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
import "./styles.css";
import "./shellLayout.css";
import "./startup.css";
import "./themeFonts.css";
import "./gardenModalLayout.css";
import "./landMapMobileTypography.css";
import "./landMapFullscreenActionLabels.css";
import "./locationDirectoryMobileTypography.css";
import "./livestockProductionMobileTypography.css";
import "./livestockHousingMobileTypography.css";
import "./livestockGroupsMobileTypography.css";
import "./livestockCareMobileTypography.css";
import "./livestockBreedingMobileTypography.css";
import "./livestockHealthMobileTypography.css";
import "./livestockPageMobileActionLabels.css";
import "./pageTitleMobileActionLabels.css";
import "./gardenModalViewport.css";
import "./modulePageActions.css";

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
      {startupFailure
        ? <main role="alert"><h1>Startup migration paused</h1><p>{startupFailure}</p><p>Your records were not replaced. Export or repair the affected local data before continuing.</p></main>
        : demoStorage ? <DemoExperience storage={demoStorage}><App /></DemoExperience> : <App />}
    </React.StrictMode>,
  );
}

async function start() {
  try {
    initializeContextAuthority(localStorage);
    initializeSettingsAuthority(localStorage);
    if (!appRuntime.isDemo && loadSessionAccount()) await productionDataPlatform.start(localStorage);
  } catch (error) {
    startupFailure = error instanceof Error ? error.message : "Startup data could not be verified.";
  }
  render();
}

if (!appRuntime.isDemo) {
  window.addEventListener("hearthland-auth-change", () => {
    if (loadSessionAccount() && productionDataPlatform.state === "compatibility") {
      void productionDataPlatform.start(localStorage).catch(error => {
        window.dispatchEvent(new CustomEvent("hearthland-data-platform-error", { detail: error instanceof Error ? error.message : String(error) }));
      });
    }
  });
}

void start();
