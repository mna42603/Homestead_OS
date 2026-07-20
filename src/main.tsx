import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { appRuntime } from "./demo/appMode";
import { DemoExperience } from "./demo/DemoExperience";
import { installDemoNetworkIsolation } from "./demo/demoNetwork";
import { installDemoStorage } from "./demo/demoStorage";
import { initializeContextAuthority } from "./contextModel";
import "./styles.css";
import "./startup.css";
import "./themeFonts.css";
import "./gardenModalLayout.css";

const demoStorage = appRuntime.isDemo ? installDemoStorage() : null;
let contextFailure = "";
try { initializeContextAuthority(localStorage); }
catch (error) { contextFailure = error instanceof Error ? error.message : "Context ownership could not be verified."; }
if (appRuntime.isDemo) installDemoNetworkIsolation(
  window as unknown as Record<string, unknown>,
  true,
  appRuntime.isHostedDemo ? ["/__demo/access/session", "/__demo/feedback"] : [],
);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {contextFailure
      ? <main role="alert"><h1>Context migration paused</h1><p>{contextFailure}</p><p>Your records were not replaced. Export or repair the affected local data before continuing.</p></main>
      : demoStorage ? <DemoExperience storage={demoStorage}><App /></DemoExperience> : <App />}
  </React.StrictMode>,
);
