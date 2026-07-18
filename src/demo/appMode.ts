export type AppMode = "production" | "demo";

export type AppRuntimeConfig = {
  mode: AppMode;
  isDemo: boolean;
  applicationVersion: string;
  buildId: string;
};

type RuntimeEnvironment = {
  VITE_APP_MODE?: string;
  VITE_APP_VERSION?: string;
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
  return Object.freeze({
    mode,
    isDemo: mode === "demo",
    applicationVersion: environment.VITE_APP_VERSION || "0.1.0",
    buildId,
  });
}

export const appRuntime = createAppRuntime({
  VITE_APP_MODE: import.meta.env.VITE_APP_MODE,
  VITE_APP_VERSION: import.meta.env.VITE_APP_VERSION,
});
