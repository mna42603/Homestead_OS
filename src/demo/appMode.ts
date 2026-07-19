export type AppMode = "production" | "demo";

export type DemoDeployment = "local" | "hosted" | null;

export type AppRuntimeConfig = {
  mode: AppMode;
  isDemo: boolean;
  demoDeployment: DemoDeployment;
  isHostedDemo: boolean;
  applicationVersion: string;
  buildId: string;
};

type RuntimeEnvironment = {
  VITE_APP_MODE?: string;
  VITE_APP_VERSION?: string;
  VITE_DEMO_DEPLOYMENT?: string;
};

declare const __APP_BUILD_ID__: string;

function compiledBuildId() {
  return typeof __APP_BUILD_ID__ === "string" ? __APP_BUILD_ID__ : "development";
}

export function createAppRuntime(
  environment: RuntimeEnvironment,
  buildId = compiledBuildId(),
): AppRuntimeConfig {
  const mode: AppMode = environment.VITE_APP_MODE === "demo" ? "demo" : "production";
  const demoDeployment: DemoDeployment = mode === "demo" && environment.VITE_DEMO_DEPLOYMENT === "hosted"
    ? "hosted"
    : mode === "demo" ? "local" : null;
  return Object.freeze({
    mode,
    isDemo: mode === "demo",
    demoDeployment,
    isHostedDemo: demoDeployment === "hosted",
    applicationVersion: environment.VITE_APP_VERSION || "0.1.0",
    buildId,
  });
}

export const appRuntime = createAppRuntime({
  VITE_APP_MODE: import.meta.env.VITE_APP_MODE,
  VITE_APP_VERSION: import.meta.env.VITE_APP_VERSION,
  VITE_DEMO_DEPLOYMENT: import.meta.env.VITE_DEMO_DEPLOYMENT,
});
