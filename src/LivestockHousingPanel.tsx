import { useMemo, useState } from "react";
import { ArrowRightLeft, ExternalLink, Home, MapPinned } from "lucide-react";
import { listAssets, openAsset } from "./assetStorage";
import { listLocations, openLocationOnMap, sessionLocationViewer } from "./landModel";
import { loadAnimalRecords } from "./livestockDomain";
import { loadLivestockGroups } from "./livestockGroups";
import { loadLivestockMovements, moveLivestockHousing, visibleLivestockHousing, type LivestockSubjectType } from "./livestockHousing";

export function LivestockHousingPanel() {
  const [revision, setRevision] = useState(0), viewer = useMemo(sessionLocationViewer, [revision]);
  const animals = useMemo(loadAnimalRecords, [revision]), groups = useMemo(loadLivestockGroups, [revision]);
  const locations = useMemo(() => listLocations({ viewer }), [viewer, revision]);
  const assets = useMemo(() => listAssets({ viewer }).filter((item) => ["livestock-equipment", "buildings", "water"].includes(item.categoryId)), [viewer, revision]);
  const movements = useMemo(() => loadLivestockMovements(), [revision]);
  const subjects = [...animals.map((record) => ({ type: "animal" as const, record })), ...groups.map((record) => ({ type: "group" as const, record }))];
  const canManage = !viewer || viewer.type === "owner" || viewer.type === "adult";
  const [subjectKey, setSubjectKey] = useState(""), [locationId, setLocationId] = useState(""), [assetIds, setAssetIds] = useState<string[]>([]), [kind, setKind] = useState<"housing-change" | "pasture-rotation" | "run-rotation">("housing-change"), [note, setNote] = useState(""), [message, setMessage] = useState("");

  function move() {
    const [subjectType, subjectId] = subjectKey.split(":") as [LivestockSubjectType, string];
    const result = moveLivestockHousing({ operationId: crypto.randomUUID(), subjectType, subjectId, toLocationId: locationId, housingAssetIds: assetIds, kind, occurredAt: new Date().toISOString(), note, actor: viewer });
    setMessage(result.ok ? "Housing and movement history updated." : result.message);
    if (result.ok) { setRevision((value) => value + 1); setNote(""); }
  }

  return <section className="housing-panel records-panel">
    <div className="records-heading"><div><h2><Home />Housing, assets & movement</h2><p>Stable Farm Map and asset links with immutable pasture, run, and housing history.</p></div></div>
    {canManage && <div className="housing-move-form"><label>Animal or group<select value={subjectKey} onChange={(event) => setSubjectKey(event.target.value)}><option value="">Choose record</option>{subjects.map(({ type, record }) => <option key={`${type}:${record.id}`} value={`${type}:${record.id}`}>{record.name} · {type}</option>)}</select></label><label>Movement<select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option value="housing-change">Housing change</option><option value="pasture-rotation">Pasture rotation</option><option value="run-rotation">Run rotation</option></select></label><label>Farm Map location<select value={locationId} onChange={(event) => setLocationId(event.target.value)}><option value="">Choose location</option>{locations.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.type}</option>)}</select></label><label>Housing and equipment<select multiple value={assetIds} onChange={(event) => setAssetIds([...event.currentTarget.selectedOptions].map((item) => item.value))}>{assets.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label className="wide">Movement note<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Reason, rotation notes, or access details" /></label><button className="primary" disabled={!subjectKey || !locationId} onClick={move}><ArrowRightLeft />Record move</button></div>}
    <div className="housing-subjects">{subjects.map(({ type, record }) => { const visible = visibleLivestockHousing(record, viewer); return <article key={`${type}:${record.id}`}><div><b>{record.name}</b><small>{type} · {visible.location?.name ?? (record.currentLocationId ? "Restricted location" : record.location || "Unassigned")}</small><span>{visible.assets.map((item) => item.name).join(", ") || ((record.housingAssetIds?.length ?? 0) ? "Restricted housing assets" : "No linked housing asset")}</span></div>{visible.location && <button onClick={() => openLocationOnMap(visible.location!.id)}><MapPinned />Open map</button>}{visible.assets.map((item) => <button key={item.id} onClick={() => openAsset(item.id)}><ExternalLink />{item.name}</button>)}</article>; })}</div>
    <div className="housing-history"><h3>Movement history</h3>{movements.length ? [...movements].reverse().map((item) => <article key={item.id}><b>{subjects.find((entry) => entry.type === item.subjectType && entry.record.id === item.subjectId)?.record.name ?? "Historical livestock record"}</b><span>{item.fromLocation?.name ?? "Unassigned"} → {item.toLocation?.name ?? "Unassigned"}</span><small>{item.occurredAt.slice(0, 10)} · {item.kind.replaceAll("-", " ")} · {item.note || "No note"}</small></article>) : <p>No movement records yet.</p>}</div>
    {message && <p role="status">{message}</p>}
  </section>;
}
