import type { DataOwner } from "./dataPlatform";
// A module mounts only when its required records are complete. Daily work can open first.
export function pageDataOwners(route: string): DataOwner[] {
  const work: DataOwner[] = ["tasks", "calendar", "scheduling"];
  if (["landmap", "setup/land"].includes(route)) return ["property", "accounting"];
  if (["weather-settings", "setup/weather"].includes(route)) return ["weather"];
  if (route.startsWith("garden")) return ["garden", "property", "accounting", ...work];
  if (["livestock", "animal-profile", "sales-ad"].includes(route)) return ["livestock", "property", "accounting", ...work];
  if (route.startsWith("property")) return ["property", "accounting", "inventory", ...work];
  if (route === "inventory") return ["inventory", "property", "accounting", ...work];
  if (route === "homeschool") return ["homeschool", ...work];
  if (route === "weather-history") return ["weather"];
  if (route === "overview") return ["property", "accounting", "weather"];
  return [];
}
