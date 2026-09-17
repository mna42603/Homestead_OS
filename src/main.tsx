import React from "react";
import { createRoot } from "react-dom/client";
import { installRandomUuidCompatibility } from "./browserCompatibility";
import { appRuntime } from "./demo/appMode";
import { loadSessionAccount } from "./userAccounts";
import { AccountEntry } from "./AccountEntry";
import "./startupEntry.css";

installRandomUuidCompatibility();
const root = createRoot(document.getElementById("root")!);
let application: Promise<typeof import("./applicationStartup")> | undefined;
function prepareApplication() {
  return application ??= import("./applicationStartup").catch(error => {
    application = undefined;
    throw error;
  });
}
async function openApplication() {
  root.render(<main className="startup-entry" role="status"><h1>Homestead OS</h1><p>Opening your homestead…</p></main>);
  try { (await prepareApplication()).mountApplication(root); }
  catch {
    root.render(<main className="startup-entry"><h1>Connection interrupted</h1><p>The app could not finish loading. Check your connection to your homestead and try again.</p><button onClick={() => void openApplication()}>Retry loading</button></main>);
  }
}
if (appRuntime.isDemo || loadSessionAccount()) {
  void openApplication();
} else {
  root.render(<React.StrictMode><AccountEntry /></React.StrictMode>);
  // Warm application code after the sign-in screen has painted. Importing this
  // module does not mount the app, read farm records, or initialize migration.
  window.setTimeout(() => { void prepareApplication().catch(() => {}); }, 750);
}
