import { gardenCatalog, plantName } from "../gardenCatalog";

export function GardenCatalogSection() {
  return <div className="catalog-layout">
    <section className="garden-detail-panel">
      <div className="garden-panel-head"><div><h2>Garden-ready plant catalog</h2><p>Taxonomy, common names, cultivated use, and readiness remain separate.</p></div><span className="catalog-release">{gardenCatalog.release}</span></div>
      <div className="catalog-table">{gardenCatalog.plants.map(plant => <article key={plant.id}><span className={plant.garden_ready ? "ready" : "review"}>{plant.garden_ready ? "Garden ready" : "Needs data"}</span><div><b>{plantName(plant)}</b><small><i>{plant.taxon.scientific_name}</i> · {plant.taxon.family}</small></div><p>{plant.propagation_methods.join(" · ").replaceAll("_", " ")}</p><em>{plant.data_status.replaceAll("_", " ")}</em></article>)}</div>
    </section>
    <section className="garden-detail-panel source-panel">
      <div className="garden-panel-head"><div><h2>Sources & licensing</h2><p>Field values retain source IDs; uncertain redistribution stays blocked.</p></div></div>
      {gardenCatalog.sources.map(source => <details key={source.source_id}><summary><span><b>{source.name}</b><small>{source.provider}</small></span><i className={source.redistribution_status.includes("requires") ? "review" : "ready"}>{source.redistribution_status.replaceAll("_", " ")}</i></summary><p>{source.notes}</p><small>{source.license}</small></details>)}
    </section>
  </div>;
}
