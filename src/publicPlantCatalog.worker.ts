import { loadPublicPlants } from "./publicPlantCatalogLoader";
import { indexPublicPlants, searchPublicPlants, type PlantSearch, type PlantSearchIndex } from "./publicPlantSearch";

let latest = 0;
let index: Promise<PlantSearchIndex> | undefined;
self.onmessage = async (event: MessageEvent<PlantSearch & { id: number; collection: "growing" | "taxonomy" }>) => {
  const input = event.data;
  latest = input.id;
  try {
    index ??= loadPublicPlants(input.collection).then(indexPublicPlants);
    const result = await searchPublicPlants(await index, input, () => input.id !== latest);
    if (result && latest === input.id) self.postMessage({ id: input.id, result });
  } catch {
    if (latest === input.id) self.postMessage({ id: input.id, error: "The bundled reference collection could not be loaded. Retry the collection." });
  }
};
