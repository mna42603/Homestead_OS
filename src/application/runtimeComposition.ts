import type { RuntimeKind } from "./contracts";
import { appRuntime, type AppRuntimeConfig } from "../demo/appMode";

export type NetworkPolicy = { runtime: RuntimeKind; allowExternalAdapters: boolean; allowSameOriginApi: boolean; reason: string };
export type RuntimeComposition = { runtime: RuntimeKind; network: NetworkPolicy };

export function composeRuntime(runtime: RuntimeKind, app: Pick<AppRuntimeConfig,"isDemo"> = appRuntime): RuntimeComposition {
  if (app.isDemo || runtime === "browser-demo") return { runtime:"browser-demo", network:{runtime:"browser-demo",allowExternalAdapters:false,allowSameOriginApi:false,reason:"Demo builds use synthetic local fixtures only."} };
  if (runtime === "offline-client") return { runtime, network:{runtime,allowExternalAdapters:false,allowSameOriginApi:false,reason:"Offline clients may read prepared data but cannot contact adapters."} };
  if (runtime === "test") return { runtime, network:{runtime,allowExternalAdapters:false,allowSameOriginApi:false,reason:"Tests must inject declared adapter behavior."} };
  return { runtime, network:{runtime,allowExternalAdapters:true,allowSameOriginApi:true,reason:"Production and desktop runtimes may use declared adapters after policy approval."} };
}