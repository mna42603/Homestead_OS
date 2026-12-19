import { useEffect, useRef, useState } from "react";
import { BookOpen, Leaf, Plus } from "lucide-react";
import { deriveClimateProfile } from "./climateProfile";
import { publicPlantManifest, publicPlantSources, publicPlantTiming, usePublicPlant, type PublicPlant } from "./publicPlantData";
import type { PlantSearchPage } from "./publicPlantSearch";
import type { CustomPlant } from "./plantLibraryTypes";
import { controlClass } from "./controlSystem";

const range = (value?: [number, number] | null, unit = "days") => value ? `${value[0]}–${value[1]} ${unit}` : "Not supplied";
const dates = (value: { start: string; end: string } | null) => value ? `${value.start} → ${value.end}` : "Not available";
const safeUrl = (url?: string) => url && /^https?:\/\//.test(url) ? url : undefined;

export function PublicPlantCatalog({ onUse }: { onUse: (plant: CustomPlant) => void }) {
  const detailRef = useRef<HTMLElement>(null);
  const [collection, setCollection] = useState<"growing" | "taxonomy">("growing");
  const [result, setResult] = useState<PlantSearchPage>({ rows: [], total: 0, page: 0, categories: [] });
  const workerRef = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [coverage, setCoverage] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<PublicPlant | null>(null);
  const [climate] = useState(deriveClimateProfile);
  const [lastFrost, setLastFrost] = useState(climate.averageLastSpringFrost);
  const [firstFrost, setFirstFrost] = useState(climate.averageFirstFallFrost);
  const [sowingDate, setSowingDate] = useState("");
  const [transplantDate, setTransplantDate] = useState("");
  useEffect(() => {
    let active = true;
    setSelected(null); setLoading(true); setError("");
    setResult({ rows: [], total: 0, page: 0, categories: [] });
    try {
      const worker = new Worker(new URL("./publicPlantCatalog.worker.ts", import.meta.url), { type: "module" });
      workerRef.current = worker;
      worker.onmessage = (event: MessageEvent<{ id: number; result?: PlantSearchPage; error?: string }>) => {
        if (!active || event.data.id !== requestId.current) return;
        if (event.data.result) setResult(event.data.result);
        setError(event.data.error ?? ""); setLoading(false);
      };
      worker.onerror = () => { if (active) { setError("The reference collection could not be opened. Retry the collection."); setLoading(false); } };
      return () => { active = false; worker.terminate(); workerRef.current = null; };
    } catch {
      setError("The reference collection could not be opened. Retry the collection."); setLoading(false);
    }
  }, [collection, attempt]);
  useEffect(() => {
    const id = ++requestId.current;
    if (!workerRef.current) return;
    setLoading(true); setError("");
    const timer = setTimeout(() => workerRef.current?.postMessage({ id, collection, query, category, sourceId, coverage, page }), 100);
    return () => clearTimeout(timer);
  }, [collection, attempt, query, category, sourceId, coverage, page]);
  useEffect(() => { if (selected) detailRef.current?.scrollIntoView({ block: "start" }); }, [selected]);
  const categories = result.categories;
  const pages = Math.max(1, Math.ceil(result.total / 24)), current = result.page;
  const shown = result.rows;
  const source = selected ? publicPlantSources[selected.sourceId] : null;
  const timing = selected ? publicPlantTiming(selected, { lastFrost, firstFrost, sowingDate, transplantDate }) : null;
  const filter = (action: () => void) => { action(); setPage(0); };
  return <section className="public-plant-catalog" aria-label="Public plant reference catalog">
    <div className="plant-panel"><div className="plant-section-heading"><div><span className="eyebrow">A broader growing library</span><h2>All plants & cover crops</h2><p>{publicPlantManifest.recordCount.toLocaleString()} growing-reference records, including {publicPlantManifest.coverCropCount} cover-crop entries, plus {publicPlantManifest.sources.usda.count.toLocaleString()} USDA taxonomic entries and their synonyms.</p></div><BookOpen size={34} /></div><p className="plant-muted">Source records can describe the same species or different cultivars. They are not a count of unique growable species. Imported growing ranges need regional and variety review; taxonomy records contain names, not planting guidance.</p>
      <div className="plant-form-grid public-catalog-filters"><label>Collection<select value={collection} onChange={(e) => { setCollection(e.target.value as typeof collection); setCategory(""); setSourceId(""); setCoverage(""); setPage(0); }}><option value="growing">Plants, cultivars & cover crops</option><option value="taxonomy">USDA complete plant checklist</option></select></label><label>Search plants<input type="search" placeholder="Common name, botanical name, cultivar, or synonym" value={query} onChange={(e) => filter(() => setQuery(e.target.value))} /></label>
        {collection === "growing" && <><label>Plant group<select value={category} onChange={(e) => filter(() => setCategory(e.target.value))}><option value="">All groups</option>{categories.map((c) => <option value={c} key={c}>{c.replaceAll("-", " ").replaceAll("_", " ")}</option>)}</select></label><label>Reference source<select value={sourceId} onChange={(e) => filter(() => setSourceId(e.target.value))}><option value="">All sources</option>{Object.entries(publicPlantSources).filter(([id]) => id !== "usda").map(([id, s]) => <option value={id} key={id}>{s.name} ({s.count.toLocaleString()})</option>)}</select></label><label>Timing coverage<select value={coverage} onChange={(e) => filter(() => setCoverage(e.target.value))}><option value="">Any coverage</option><option value="germination">Germination ranges available</option><option value="maturity">Maturity range and starting point</option><option value="frost">Explicit first/last frost offsets</option></select></label></>}
      </div><details><summary>Collection sources, licensing & coverage</summary><div className="public-source-grid">{Object.entries(publicPlantSources).map(([id, s]) => <article key={id}><h3>{s.name}</h3><p>{s.count.toLocaleString()} records · {s.license}</p><p>{s.status}</p><p>Germination: {s.germinationCount.toLocaleString()} · Maturity ranges: {s.maturityCount.toLocaleString()} · Frost offsets: {s.frostOffsetCount.toLocaleString()}</p><p>{s.url && <a href={s.url} target="_blank" rel="noreferrer">Source</a>}{s.licenseUrl && <> · <a href={s.licenseUrl} target="_blank" rel="noreferrer">Reuse terms</a></>}</p><small>Snapshot {s.version.slice(0, 12)} · accessed September 9, 2026</small></article>)}</div><p>Existing reviewed Garden profiles remain separate. Public text availability does not grant image reuse rights: additional photos are shown only after license review.</p></details>
    </div>
    {loading && <p role="status" className="plant-notice">Loading the bundled {collection === "taxonomy" ? "USDA checklist" : "growing reference collection"}…</p>}
    {error && <p role="alert" className="form-error">{error} <button className={controlClass("secondary")} onClick={() => setAttempt((n) => n + 1)}>Retry collection</button></p>}
    {!loading && !error && <div className="plant-library-layout public-catalog-results"><section className="plant-panel"><h3>{result.total.toLocaleString()} matching records</h3><p className="plant-muted">Showing {result.total ? current * 24 + 1 : 0}–{Math.min((current + 1) * 24, result.total)}. Choose a record to inspect its dates and sources.</p><div className="plant-planting-list">{shown.map((p) => <button key={p.id} aria-pressed={selected?.id === p.id} className={selected?.id === p.id ? "is-selected" : ""} onClick={() => { setSelected(p); setSowingDate(""); setTransplantDate(""); }}><b>{p.name}</b><span>{p.scientificName}</span><small>{publicPlantSources[p.sourceId].name} · {p.category.replaceAll("-", " ")}</small></button>)}</div>{!result.total && <p>No matches. Try another name, source, or group.</p>}<div className="plant-actions"><button className={controlClass("secondary")} disabled={current === 0} onClick={() => setPage(current - 1)}>Previous plants</button><span>Page {current + 1} / {pages}</span><button className={controlClass("secondary")} disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next plants</button></div></section>
      {selected && source && timing ? <section ref={detailRef} className="plant-panel public-plant-profile" aria-label="Selected public plant"><span className="eyebrow">{selected.category === "taxonomy" ? "Taxonomic reference" : "Imported growing reference"}</span><h2>{selected.name}</h2><p className="plant-scientific">{selected.scientificName}</p><p className="plant-muted">{source.name} · {source.license} · {source.status}</p><button className={controlClass("primary")} onClick={() => { try { onUse(usePublicPlant(selected)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to add this plant."); } }}><Plus size={16} />Use this plant</button><p className="plant-muted">Adds a local plant with its source snapshot, ready for planting and supplier records. Reusing this reference keeps your existing plant and edits.</p>
        {selected.category === "taxonomy" ? <><h3>Names & classification</h3><p>Family: {selected.family || "Not supplied"} · USDA symbol: {selected.sourceRecordId}</p><p>No germination, growth, harvest, or frost timing is supplied by this checklist.</p><details><summary>Synonyms ({selected.aliases?.length ?? 0})</summary>{selected.aliases?.map((name) => <p key={name}>{name}</p>)}</details></> : <><dl className="plant-traits"><div><dt>Germination</dt><dd>{range(selected.germinationDays)}</dd></div><div><dt>{selected.category === "cover-crop" ? "Growth / maturity milestone" : "First maturity / harvest / bloom"}</dt><dd>{range(selected.maturityDays)}</dd></div><div><dt>Maturity measured from</dt><dd>{selected.maturityBasis}</dd></div><div><dt>Germination soil temperature</dt><dd>{range(selected.germinationTemperatureF, "°F")}</dd></div><div><dt>Propagation</dt><dd>{selected.propagation || "Not supplied"}</dd></div><div><dt>Plant spacing</dt><dd>{range(selected.spacingIn, "in")}</dd></div><div><dt>Sun</dt><dd>{selected.sun || "Not supplied"}</dd></div><div><dt>Water</dt><dd>{selected.water || "Not supplied"}</dd></div></dl>
          <details><summary>Growth, soil & establishment details</summary><dl className="plant-traits"><div><dt>Mature height</dt><dd>{selected.heightText || (selected.heightIn ? range(selected.heightIn, "in") : range(selected.heightCm, "cm"))}</dd></div><div><dt>Mature spread</dt><dd>{selected.spreadIn ? range(selected.spreadIn, "in") : range(selected.spreadCm, "cm")}</dd></div><div><dt>Row spacing</dt><dd>{selected.spacingText || range(selected.rowSpacingCm, "cm")}</dd></div><div><dt>Soil pH</dt><dd>{range(selected.soilPh, "")}</dd></div><div><dt>Source zone range</dt><dd>{range(selected.hardinessZones, "")}</dd></div><div><dt>Seed starting before transplant</dt><dd>{range(selected.seedStartLeadWeeks, "weeks")}</dd></div><div><dt>Hardening</dt><dd>{range(selected.hardeningDays)}</dd></div><div><dt>Pollination</dt><dd>{selected.pollination?.replaceAll("_", " ") || "Not supplied"}</dd></div></dl></details><h3>Frost-relative planting</h3><p>{selected.plantingNote || "No seasonal planting note supplied."}</p><p>{selected.plantingOffsetWeeks && ["first_frost", "last_frost"].includes(selected.plantingAnchor ?? "") ? `${selected.plantingOffsetWeeks.join(" to ")} weeks relative to ${selected.plantingAnchor === "last_frost" ? "last spring frost" : "first fall frost"}. Negative values mean before frost.` : "No explicit frost offset is available."}</p>
          <div className="plant-form-grid"><label>Last spring frost<input type="date" value={lastFrost} onChange={(e) => setLastFrost(e.target.value)} /></label><label>First fall frost<input type="date" value={firstFrost} onChange={(e) => setFirstFrost(e.target.value)} /></label><label>Sowing date<input type="date" value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} /></label><label>Transplanting date<input type="date" value={transplantDate} onChange={(e) => setTransplantDate(e.target.value)} /></label></div><p className="plant-muted">Frost values start from Homestead Setup. Changes here only preview dates. Hardiness zones do not determine frost dates. Use sowing dates for seeds and transplanting dates for established plants.</p>
          <dl className="plant-traits"><div><dt>{timing.plantingAction}</dt><dd>{dates(timing.planting)}</dd></div><div><dt>Expected germination</dt><dd>{dates(timing.germination)}</dd></div><div><dt>{selected.category === "cover-crop" ? "Growth milestone estimate" : "First maturity estimate"}</dt><dd>{dates(timing.maturity)}</dd></div></dl>{timing.missingPlanting && <p className="plant-muted">{timing.missingPlanting}</p>}{timing.missingMaturity && <p className="plant-muted">{timing.missingMaturity}</p>}{timing.extendsPastFrost && <p className="plant-notice">The maturity window extends beyond first fall frost for this frost-tender plant. Review the variety, planting date, and protection.</p>}
          {selected.category === "cover-crop" && <p className="plant-notice">A growth milestone is not a termination recommendation. Confirm winter survival, growth stage, method, and the following crop before terminating a cover crop. <a href="https://www.sare.org/resources/managing-cover-crops-profitably-3rd-edition/" target="_blank" rel="noreferrer">SARE cover-crop guide</a></p>}
          <h3>Source growing notes</h3><p className="plant-user-notes">{selected.growingNotes || "No growing notes supplied."}</p><p className="plant-muted">Imported notes and predicted dates are unreviewed planning references. Confirm the cultivar and local conditions before using them for field work.</p>
        </>}
        <details><summary>Record provenance</summary><p>{safeUrl(selected.sourceUrl) && <a href={safeUrl(selected.sourceUrl)} target="_blank" rel="noreferrer">Original record source</a>}</p><p>Source record: {selected.sourceRecordId} · snapshot {source.version}</p><p>{source.licenseUrl && <a href={source.licenseUrl} target="_blank" rel="noreferrer">{source.license}</a>}</p>{selected.sourceReferences.map((text, index) => <p key={index}>{text}</p>)}<p className="plant-muted">Normalized into Homestead fields; unknown values preserved. No third-party images or universal companion scores were imported.</p></details>
      </section> : <section className="plant-panel plant-empty"><Leaf size={40} /><h2>Find what you want to grow</h2><p>Search vegetables, herbs, fruit, flowers, grains, cover crops, and cultivars. Select a record to see the available timing and its source.</p></section>}
    </div>}
  </section>;
}
