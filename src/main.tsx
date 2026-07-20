import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { appRuntime } from "./demo/appMode";
import { DemoExperience } from "./demo/DemoExperience";
import { installDemoNetworkIsolation } from "./demo/demoNetwork";
import { installDemoStorage } from "./demo/demoStorage";
import "./styles.css";
import "./startup.css";
import "./themeFonts.css";
import "./gardenModalLayout.css";

const demoStorage = appRuntime.isDemo ? installDemoStorage() : null;
if (appRuntime.isDemo) installDemoNetworkIsolation(
  window as unknown as Record<string, unknown>,
  true,
  appRuntime.isHostedDemo ? ["/__demo/access/session", "/__demo/feedback"] : [],
);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {demoStorage ? <DemoExperience storage={demoStorage}><App /></DemoExperience> : <App />}
  </React.StrictMode>,
);
