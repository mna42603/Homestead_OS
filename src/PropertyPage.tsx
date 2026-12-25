import type { ExportProgress } from "./exportProcessing";
import { ReceiptOriginalsPanel } from "./ReceiptOriginalsPanel";
import { saveReceiptWithOriginals } from "./receiptOriginals";
import { dateOnlyFromLocalDate } from "./canonicalValues";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, Camera, Download, LoaderCircle, MapPinned, Plus, Receipt, Trash2, Wrench, X } from "lucide-react";
import { assetRegistry } from "./assetConfig";
import { appendAudit, createAsset, loadAssets, loadExpenses, loadReceipts, saveExpenses, type ExpenseTransaction, type ReceiptRecord } from "./assetStorage";
import { prepareReceiptDocuments, type PreparedDocumentPage } from "./documentProcessing";
import { LocalTesseractReceiptProvider, duplicateReceiptConfidence, type OcrProviderResult } from "./ocrProvider";
import { generateAccountingPackage, loadPackageHistory, unresolvedAccountingItems } from "./accountingExport";
import { listMaintenanceHistory, listMaintenancePlans } from "./maintenanceStorage";
import { ExpenseLinkEditor } from "./ExpenseLinkEditor";
import { AssetWorkspace } from "./AssetWorkspace";
import { createLocation, listLocations, sessionLocationViewer } from "./landModel";
import { useModalSurface } from "./components/AccessibleDialog";
import "./property.css";
import "./propertyWorkspace.css";
import "./calmModule.css";

const cents = (value: string) => Math.round((Number(value) || 0) * 100);
const dollars = (value: number) => (value / 100).toFixed(2);
const today = () => dateOnlyFromLocalDate(new Date());
const provider = new LocalTesseractReceiptProvider();
type AllocationDraft = { id: string; assetId: string; maintenancePlanId: string; maintenanceHistoryId: string; receiptLineItemId: string; categoryId: string; amount: string; businessUsePercent: number };
type PropertyFilter = "all" | "places" | "gear" | "expenses";

export function PropertyPage() {
  const exportController = useRef<AbortController | null>(null);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null), [exportStatus, setExportStatus] = useState("");
  useEffect(() => () => exportController.current?.abort(), []);
  const [assets, setAssets] = useState(loadAssets), [expenses, setExpenses] = useState(loadExpenses), [receipts, setReceipts] = useState(loadReceipts);
  const [addingAsset, setAddingAsset] = useState(false), [addingExpense, setAddingExpense] = useState(false);
  const [itemKind, setItemKind] = useState<"place" | "gear">("gear");
  const [assetCategory, setAssetCategory] = useState(assetRegistry.categories[0].id), [assetTypeId, setAssetTypeId] = useState(assetRegistry.types[0]?.id ?? "");
  const [assetName, setAssetName] = useState(""), [assetLocation, setAssetLocation] = useState(""), [assetOwnership, setAssetOwnership] = useState("owned"), [assetLifecycle, setAssetLifecycle] = useState("active"), [assetAcquisitionDate, setAssetAcquisitionDate] = useState(""), [assetCost, setAssetCost] = useState(""), [assetAttributes, setAssetAttributes] = useState<Record<string, string>>({});
  const [placeType, setPlaceType] = useState("paddock");
  const [vendor, setVendor] = useState(""), [date, setDate] = useState(today), [total, setTotal] = useState(""), [tax, setTax] = useState(""), [paymentMethod, setPaymentMethod] = useState(""), [lineItems, setLineItems] = useState<Array<{ id: string; description: string; amount: string }>>([]), [description, setDescription] = useState(""), [paymentAccount, setPaymentAccount] = useState(""), [classification, setClassification] = useState<ExpenseTransaction["reviewClassification"]>("repair");
  const [pages, setPages] = useState<PreparedDocumentPage[]>([]), [originals, setOriginals] = useState<Array<{ id: string; name: string; type: string; size: number }>>([]), [ocr, setOcr] = useState<OcrProviderResult | null>(null);
  const [processing, setProcessing] = useState(false), [status, setStatus] = useState(""), [error, setError] = useState(""), [duplicates, setDuplicates] = useState<string[]>([]);
  const [allocations, setAllocations] = useState<AllocationDraft[]>([{ id: crypto.randomUUID(), assetId: "", maintenancePlanId: "", maintenanceHistoryId: "", receiptLineItemId: "", categoryId: "repair", amount: "", businessUsePercent: 100 }]);
  const [exportYear, setExportYear] = useState(new Date().getFullYear()), [exportNotes, setExportNotes] = useState(""), [exporting, setExporting] = useState(false), [history, setHistory] = useState(loadPackageHistory);
  const [selectedGearId, setSelectedGearId] = useState<string | null>(() => sessionStorage.getItem("hearthland.asset-workspace.selected-id"));
  useEffect(() => { if (selectedGearId) window.dispatchEvent(new CustomEvent("hearthland-open-asset", { detail: { id: selectedGearId } })); }, [selectedGearId]);
  const receiptFilesRef = useRef<File[]>([]), receiptIdRef = useRef<string | null>(null);
  const assetDialogRef = useRef<HTMLFormElement | null>(null), expenseDialogRef = useRef<HTMLFormElement | null>(null);
  const addItemTriggerRef = useRef<HTMLButtonElement | null>(null), logExpenseTriggerRef = useRef<HTMLButtonElement | null>(null);
  const viewer = sessionLocationViewer(), financialAccess = !viewer || viewer.type === "owner" || viewer.type === "adult";
  useModalSurface(addingAsset && financialAccess, () => setAddingAsset(false), assetDialogRef, addItemTriggerRef);
  useModalSurface(addingExpense, () => setAddingExpense(false), expenseDialogRef, logExpenseTriggerRef);

  useEffect(() => { const refresh = () => setAssets(loadAssets()); window.addEventListener("hearthland-assets-change", refresh); return () => window.removeEventListener("hearthland-assets-change", refresh); }, []);
  const [expenseLimit, setExpenseLimit] = useState(100);
  const sortedExpenses = useMemo(() => [...expenses].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)), [expenses]);
  const receiptById = useMemo(() => new Map(receipts.map((receipt) => [receipt.id, receipt])), [receipts]);
  const maintenancePlans = listMaintenancePlans(), maintenanceHistory = listMaintenanceHistory();
  const availableTypes = assetRegistry.types.filter((type) => type.categoryId === assetCategory);
  const assetType = assetRegistry.typeById.get(assetTypeId) ?? availableTypes[0];
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const unresolved = useMemo(() => unresolvedAccountingItems(exportYear, assets, expenses, receipts), [exportYear, assets, expenses, receipts]);
  const parcels = listLocations({ viewer });
  const monthName = new Date().toLocaleString(undefined, { month: "long" });
  const monthPrefix = today().slice(0, 7);
  const monthSpend = expenses.filter((item) => item.expenseDate.startsWith(monthPrefix)).reduce((sum, item) => sum + item.totalCents, 0);

  const filterFromRoute = (): PropertyFilter => {
    const hash = window.location.hash.replace(/^#/, "");
    if (hash === "property/assets") return "gear";
    if (hash === "property/expenses") return financialAccess ? "expenses" : "gear";
    return "all";
  };
  const [filter, setFilter] = useState<PropertyFilter>(filterFromRoute);
  useEffect(() => { const sync = () => setFilter(filterFromRoute()); window.addEventListener("hashchange", sync); return () => window.removeEventListener("hashchange", sync); }, [financialAccess]);
  const selectFilter = (next: PropertyFilter) => {
    window.location.hash = next === "gear" ? "property/assets" : next === "expenses" ? "property/expenses" : "property";
    setFilter(next);
  };

  function addAsset(event: React.FormEvent) {
    event.preventDefault();
    if (!financialAccess) return;
    if (!assetName.trim()) return;
    if (itemKind === "place") {
      const result = createLocation({
        householdId: null, type: (placeType || "other") as Parameters<typeof createLocation>[0]["type"], subtype: "", name: assetName.trim(), description: "", active: true,
        geometryKind: "logical", geometry: null, accuracyMeters: null, parentId: null, aliases: [],
        access: { visibility: "household", allowedParticipantIds: [], safetySensitive: false }, safetyNotes: "",
        source: { owner: "property", recordId: null }, temporary: false, seasonal: false, notes: assetLocation.trim(),
      });
      if (!result.ok) { setError(result.error); return; }
      setAddingAsset(false); setAssetName(""); setError("");
      return;
    }
    const type = assetType ?? assetRegistry.types[0];
    if (!type) return;
    const result = createAsset({ categoryId: type.categoryId, subtypeId: type.id, assetTypeId: type.id, name: assetName.trim(), description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: assetLocation.trim(), ownershipStatus: assetOwnership, lifecycleStatus: assetLifecycle, conditionRating: "good", acquisitionDate: assetAcquisitionDate, acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: assetCost ? cents(assetCost) : null, currentEstimatedValueCents: null, attributes: assetAttributes, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
    if (!result.ok) { setError(result.error.message); return; }
    const asset = result.value;
    appendAudit({ recordType: "asset", recordId: asset.id, action: "created", changes: { assetTypeId: { before: null, after: asset.assetTypeId }, name: { before: null, after: asset.name } }, reason: "Asset added" });
    setAssets(loadAssets());
    setAllocations((current) => current.map((item, index) => index === 0 ? { ...item, assetId: asset.id } : item));
    setAddingAsset(false); setAssetName(""); setAssetTypeId(assetRegistry.types[0]?.id ?? ""); setAssetAttributes({}); setError("");
  }

  async function scan(files?: FileList | null) {
    if (!files?.length) return;
    setProcessing(true); setError(""); setDuplicates([]);
    try {
      const selected = [...files];
      receiptFilesRef.current = selected;
      receiptIdRef.current = crypto.randomUUID();
      const prepared = await prepareReceiptDocuments(selected);
      setPages(prepared);
      setOriginals(selected.map((file, index) => ({ id: prepared[index]!.id, name: file.name, type: file.type, size: file.size })));
      setStatus(`Running local OCR on ${prepared.length} page${prepared.length === 1 ? "" : "s"}…`);
      const result = await provider.recognize(prepared.map((page) => page.dataUrl), (stage, progress) => setStatus(`${stage.replaceAll("_", " ")} · ${Math.round(progress * 100)}%`));
      setOcr(result); setVendor(result.structured.vendor); setDate(result.structured.date || today());
      const proposedTotal = dollars(result.structured.totalCents);
      setTotal(proposedTotal); setTax(dollars(result.structured.taxCents));
      setLineItems(result.structured.lineItems.map((item, index) => ({ id: "line:" + (index + 1), description: item.description, amount: dollars(item.amountCents) })));
      setAllocations((current) => current.map((item, index) => index === 0 ? { ...item, amount: proposedTotal } : item));
      const matches = duplicateReceiptConfidence({ vendor: result.structured.vendor, date: result.structured.date, amountCents: cents(proposedTotal), rawText: result.rawText }, receipts);
      setDuplicates(matches.map((item) => `${Math.round(item.confidence * 100)}% match · ${item.reasons.join(", ")}`));
      setStatus(result.documentConfidence > 0 ? `OCR complete across ${prepared.length} page${prepared.length === 1 ? "" : "s"}. Review every proposed value.` : "Automatic text extraction is unavailable. Enter and review the receipt details; originals will be stored when you save.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The receipt could not be processed.");
    } finally { setProcessing(false); }
  }
  function updateAllocation(id: string, patch: Partial<AllocationDraft>) {
    setAllocations((current) => current.map((item) => item.id === id ? { ...item, ...patch, ...(patch.assetId !== undefined && patch.assetId !== item.assetId ? { maintenancePlanId: "", maintenanceHistoryId: "" } : {}) } : item));
  }
  function addAllocation() {
    setAllocations((current) => [...current, { id: crypto.randomUUID(), assetId: "", maintenancePlanId: "", maintenanceHistoryId: "", receiptLineItemId: "", categoryId: "supplies", amount: "", businessUsePercent: 100 }]);
  }

  async function saveExpense(event: React.FormEvent) {
    event.preventDefault();
    if (processing) return;
    const totalCents = cents(total);
    const nextAllocations = allocations.length === 1 && !allocations[0]?.amount ? allocations.map((item) => ({ ...item, amount: total })) : allocations;
    const allocated = nextAllocations.reduce((sum, item) => sum + cents(item.amount), 0);
    if (!vendor.trim() || !date || totalCents <= 0) { setError("Enter what it was for, the date, and the amount."); return; }
    if (allocated !== totalCents) { setError(`Allocations total $${dollars(allocated)} but the receipt total is $${dollars(totalCents)}.`); return; }
    setProcessing(true); setError("");
    try {
      const now = new Date().toISOString(), receiptId = originals.length ? (receiptIdRef.current ??= crypto.randomUUID()) : null;
      let receipt: ReceiptRecord | undefined;
      if (receiptId && ocr) {
        receipt = { id: receiptId, status: "confirmed", originals, pages: pages.map((page, index) => ({ id: page.id, pageNumber: page.pageNumber, sourceDocumentId: page.id, sourceName: page.fileName, rawText: ocr.pages[index]?.text ?? "", confidence: ocr.pages[index]?.confidence ?? 0 })), ocr: { rawText: ocr.rawText, structured: ocr.structured, documentConfidence: ocr.documentConfidence, providerId: ocr.providerId, providerVersion: ocr.providerVersion, processedAt: ocr.processedAt }, proposed: { vendor: ocr.structured.vendor, date: ocr.structured.date, totalCents: ocr.structured.totalCents, taxCents: ocr.structured.taxCents ?? 0, paymentMethod: "", categoryId: classification, lineItems: ocr.structured.lineItems.map((item, index) => ({ id: "line:" + (index + 1), description: item.description, quantity: null, amountCents: item.amountCents, categoryId: classification })) }, confirmed: { vendor: vendor.trim(), date, totalCents, taxCents: cents(tax), paymentMethod, categoryId: classification, lineItems: lineItems.map((item) => ({ id: item.id, description: item.description.trim(), quantity: null, amountCents: cents(item.amount), categoryId: classification })) }, corrections: [{ field: "vendor", proposed: ocr.structured.vendor, confirmed: vendor.trim() }, { field: "date", proposed: ocr.structured.date, confirmed: date }, { field: "totalCents", proposed: ocr.structured.totalCents, confirmed: totalCents }, { field: "taxCents", proposed: ocr.structured.taxCents ?? 0, confirmed: cents(tax) }].filter((item) => item.proposed !== item.confirmed), createdAt: now, confirmedAt: now };
        receipt = await saveReceiptWithOriginals(receipt, receiptFilesRef.current);
        setReceipts(loadReceipts());
        appendAudit({ recordType: "receipt", recordId: receipt.id, action: "confirmed", changes: Object.fromEntries(receipt.corrections.map((item) => [item.field, { before: item.proposed, after: item.confirmed }])), reason: "User reviewed OCR proposal" });
      }
      const transaction: ExpenseTransaction = { id: crypto.randomUUID(), homesteadId: "local", expenseDate: date, vendor: vendor.trim(), description: description.trim(), subtotalCents: totalCents, taxCents: cents(tax), feesCents: 0, discountsCents: 0, totalCents, currency: ocr?.structured.currency ?? "USD", paymentMethod, paymentAccount: paymentAccount.trim(), receiptId, allocations: nextAllocations.map((item) => ({ id: item.id, assetId: item.assetId || null, relatedAssetIds: [], maintenancePlanId: item.maintenancePlanId || null, maintenanceHistoryId: item.maintenanceHistoryId || null, taskId: null, completionId: null, receiptLineItemId: item.receiptLineItemId || null, vendorId: null, vendorReference: vendor.trim(), costClassification: item.categoryId === "fuel" ? "fuel" : item.categoryId === "replacement-part" ? "parts" : item.categoryId === "preventative-maintenance" || item.categoryId === "repair" ? "service-labor" : classification === "new-asset-acquisition" ? "capital-purchase" : "operating", linkHistory: [], propertyLocation: "", project: "", operationalCategoryId: item.categoryId, accountingCategoryId: "", amountCents: cents(item.amount), businessUsePercent: item.businessUsePercent })), reviewClassification: classification, notes: "", confirmed: true, createdAt: now, updatedAt: now };
      saveExpenses([...expenses, transaction]);
      appendAudit({ recordType: "expense", recordId: transaction.id, action: "created", changes: { totalCents: { before: null, after: totalCents }, allocations: { before: null, after: transaction.allocations.length } }, reason: "Reviewed expense saved" });
      setExpenses(loadExpenses()); setVendor(""); setDate(today()); setTotal(""); setTax(""); setPaymentMethod(""); setLineItems([]); setDescription(""); setPaymentAccount(""); setPages([]); setOriginals([]); receiptFilesRef.current = []; receiptIdRef.current = null; setOcr(null); setDuplicates([]); setAllocations([{ id: crypto.randomUUID(), assetId: "", maintenancePlanId: "", maintenanceHistoryId: "", receiptLineItemId: "", categoryId: "repair", amount: "", businessUsePercent: 100 }]); setStatus("Expense saved."); setError(""); setAddingExpense(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The receipt could not be saved. Retry with the original files.");
    } finally { setProcessing(false); }
  }

  async function exportPackage(supersedesPackageId?: string) {
    if (exportController.current) return;
    const controller = new AbortController();
    exportController.current = controller; setExportProgress(null); setExportStatus(""); setExporting(true); setError("");
    try {
      const result = await generateAccountingPackage({ year: exportYear, notes: exportNotes, assets, expenses, receipts, supersedesPackageId }, { signal: controller.signal, onProgress: setExportProgress });
      controller.signal.throwIfAborted();
      const link = document.createElement("a"); link.href = URL.createObjectURL(result.blob); link.download = result.fileName; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setHistory(loadPackageHistory());
      setExportStatus(`Generated ${result.fileName} with ${result.manifest.unresolvedIssues.length} unresolved item(s).`);
    } catch (reason) {
      if (controller.signal.aborted) setExportStatus("Export cancelled. No package was downloaded.");
      else setExportStatus(reason instanceof Error ? reason.message : "Package generation failed.");
    } finally { exportController.current = null; setExporting(false); }
  }

  const activeAssets = assets.filter((asset) => !asset.archivedAt);
  const archivedAssets = assets.filter((asset) => asset.archivedAt);
  const rows = [
    ...(filter === "all" || filter === "places" ? parcels.map((parcel) => ({ id: parcel.id, kind: "place" as const, name: parcel.name, detail: `${parcel.type}${parcel.subtype ? ` · ${parcel.subtype}` : ""}`, status: parcel.active ? "Place" : "Inactive", sort: parcel.updatedAt })) : []),
    ...(filter === "all" || filter === "gear" ? activeAssets.map((asset) => ({ id: asset.id, kind: "gear" as const, name: asset.name, detail: `${assetRegistry.typeById.get(asset.assetTypeId)?.name ?? asset.assetTypeId} · ${asset.conditionRating}`, status: asset.lifecycleStatus, sort: asset.updatedAt })) : []),
    ...(financialAccess && (filter === "all" || filter === "expenses") ? sortedExpenses.map((item) => ({ id: item.id, kind: "expense" as const, name: item.vendor, detail: item.description || item.reviewClassification, status: `$${dollars(item.totalCents)}`, sort: item.expenseDate })) : []),
  ].sort((left, right) => right.sort.localeCompare(left.sort));

  function openAddItem() {
    if (!financialAccess) return;
    setItemKind("gear");
    setAssetName("");
    setAssetTypeId(assetRegistry.types[0]?.id ?? "");
    setAssetCategory(assetRegistry.types[0]?.categoryId ?? assetRegistry.categories[0].id);
    setError("");
    setAddingAsset(true);
  }
  function openLogExpense() {
    setDate(today());
    setError("");
    setAddingExpense(true);
  }

  return <div className="property-page calm-module">
    <section className="page-title">
      <div>
        <span className="eyebrow">PROPERTY</span>
        <h1>Property</h1>
        <p className="calm-summary">Places, gear & expenses</p>
        {financialAccess && <p className="calm-spend">Spent in {monthName} ${dollars(monthSpend)}</p>}
      </div>
      <div className="calm-actions">
        {financialAccess && <button ref={logExpenseTriggerRef} type="button" className="calm-primary" onClick={openLogExpense}>Log expense</button>}
        {financialAccess && <button ref={addItemTriggerRef} aria-label="Add item" type="button" className="calm-secondary" onClick={openAddItem}>Add item</button>}
      </div>
    </section>
    <div className="calm-pills" role="group" aria-label="Property filters">
      <button type="button" aria-pressed={filter === "all"} onClick={() => selectFilter("all")}>All</button>
      <button type="button" aria-pressed={filter === "places"} onClick={() => selectFilter("places")}>Places</button>
      <button type="button" aria-pressed={filter === "gear"} onClick={() => selectFilter("gear")}>Gear</button>
      {financialAccess && <button type="button" aria-pressed={filter === "expenses"} onClick={() => selectFilter("expenses")}>Expenses</button>}
    </div>
    <section className="calm-list" aria-label="Places, gear, and expenses">
      {rows.length ? rows.map((row) => <button type="button" className="calm-row" key={`${row.kind}:${row.id}`} onClick={() => { if (row.kind === "gear") { setSelectedGearId(row.id); sessionStorage.setItem("hearthland.asset-workspace.selected-id", row.id); } }}>
        <span className="calm-icon">{row.kind === "place" ? <MapPinned /> : row.kind === "gear" ? <Wrench /> : <Receipt />}</span>
        <span><b>{row.name}</b><small>{row.detail}</small></span>
        <span className="calm-status">{row.status}</span>
      </button>) : <p className="calm-empty">Nothing here yet. Add a place or piece of gear to start the list.</p>}
    </section>
    {selectedGearId && <AssetWorkspace embedded onChanged={() => setAssets(loadAssets())} />}
    {status && !addingExpense && <p className="property-status" role="status">{status}</p>}
    <details className="calm-disclosure">
      <summary>Year-end & reports<small>Accountant package, receipts, archived items</small></summary>
      <p><a className="module-settings-link" href="#property/settings">Property settings</a> · <a href="#setup/land">Review land settings</a></p>
      {financialAccess && <>
        <section className="expense-history">
          <div className="property-panel-head"><div><h2>Receipts and confirmed expenses</h2><p>Transaction facts remain separate from receipt evidence.</p></div></div>
          {expenses.length ? <div>{sortedExpenses.slice(0, expenseLimit).map((item) => <article key={item.id}><span className="expense-icon"><Receipt /></span><div><b>{item.vendor}</b><small>{item.description || item.reviewClassification}</small><small>{item.allocations.map((value) => assetById.get(value.assetId ?? "")?.name ?? "General farm").join(", ")}</small></div><time>{new Date(`${item.expenseDate}T12:00:00`).toLocaleDateString()}</time><strong>${dollars(item.totalCents)}</strong><ExpenseLinkEditor expense={item} assets={assets} />{item.receiptId && <Archive />}{(item.receiptId && receiptById.has(item.receiptId) ? [receiptById.get(item.receiptId)!] : []).map((receipt) => <ReceiptOriginalsPanel key={receipt.id} receipt={receipt} />)}</article>)}<p role="status">Showing {Math.min(expenseLimit, expenses.length)} of {expenses.length} transactions.</p>{expenseLimit < expenses.length && <button type="button" onClick={() => setExpenseLimit((limit) => limit + 100)}>Load more transactions</button>}</div> : <div className="property-empty compact"><Receipt /><p>No confirmed transactions yet.</p></div>}
        </section>
        <section className="accounting-export"><div className="property-panel-head"><div><h2>Year-end accountant package</h2><p>PDF reports, traceable CSVs, manifest, hashes, audit summary, and original documents.</p></div><Download /></div>{exportStatus && <p role="status">{exportStatus}</p>}<div className="export-controls"><label>Reporting year<input type="number" min="2000" max="2100" value={exportYear} onChange={(event) => setExportYear(Number(event.target.value))} /></label><label className="wide">Questions or notes for the accountant<textarea value={exportNotes} onChange={(event) => setExportNotes(event.target.value)} placeholder="Uncertain classifications, mixed use, missing records, or questions…" /></label><div className="export-review"><b>{unresolved.length} unresolved item{unresolved.length === 1 ? "" : "s"}</b><small>Warnings are included in the package and do not block export.</small>{unresolved.slice(0, 4).map((item) => <span key={item}>{item}</span>)}</div><button data-process-action className="primary" disabled={exporting} onClick={() => void exportPackage()}>{exporting ? "Building package…" : "Generate ZIP package"}</button>{exporting && <div role="status" aria-live="polite"><p>{exportProgress ? `${exportProgress.stage}: ${exportProgress.completed} / ${exportProgress.total}` : "Preparing export…"}</p><button type="button" onClick={() => exportController.current?.abort()}>Cancel export</button></div>}</div>{history.length > 0 && <div className="export-history"><b>Export history</b>{[...history].reverse().map((item) => <article key={item.id}><span>{item.year} · {item.status} · {new Date(item.generatedAt).toLocaleString()}</span><small>{item.fileName} · {item.unresolvedCount} unresolved</small><button disabled={exporting} onClick={() => void exportPackage(item.id)}>Generate corrected package</button></article>)}</div>}</section>
        <p className="tax-note"><b>Record-keeping aid, not tax advice.</b> Operational categories and review classifications preserve facts for an accountant; they do not decide deductibility, capitalization, depreciation, or tax treatment.</p>
      </>}
      <section>
        <h2>Archived and retired items</h2>
        {archivedAssets.length ? archivedAssets.map((asset) => <p key={asset.id}>{asset.name}</p>) : <p>No retired gear yet.</p>}
      </section>
    </details>
    {addingExpense && financialAccess && createPortal(<div className="modal-backdrop" onMouseDown={() => setAddingExpense(false)}><form ref={expenseDialogRef} className="modal receipt-panel calm-sheet" role="dialog" aria-modal="true" aria-labelledby="property-expense-title" tabIndex={-1} onSubmit={saveExpense} onMouseDown={(event) => event.stopPropagation()}>
      <button className="modal-close" type="button" aria-label="Close expense sheet" onClick={() => setAddingExpense(false)}><X /></button>
      <h2 id="property-expense-title">Log expense</h2>
      <div className="calm-sheet-fields">
        <label>What for?<input aria-label="Vendor" value={vendor} onChange={(event) => setVendor(event.target.value)} required /></label>
        <label>Amount<input aria-label="Total" type="number" min=".01" step=".01" value={total} onChange={(event) => { setTotal(event.target.value); setAllocations((current) => current.length === 1 ? current.map((item) => ({ ...item, amount: event.target.value })) : current); }} required /></label>
        <details className="workflow-options"><summary>More details</summary>
          <label>Date<input aria-label="Date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
          <label className={pages.length ? "receipt-drop ready" : "receipt-drop"}><Camera /><b>{processing ? "Processing document…" : pages.length ? "Add or replace pages" : "Receipt photo"}</b><input type="file" accept="image/*,application/pdf" capture="environment" multiple disabled={processing} onChange={(event) => void scan(event.target.files)} /></label>
          {pages.length > 0 && <div className="receipt-pages">{pages.map((page) => <figure key={page.id}><img src={page.dataUrl} alt={`Receipt page ${page.pageNumber}`} /><figcaption>Page {page.pageNumber}</figcaption></figure>)}</div>}
          <label>Category<select value={classification} onChange={(event) => setClassification(event.target.value as ExpenseTransaction["reviewClassification"])}><option value="repair">Repair</option><option value="preventative-maintenance">Preventative maintenance</option><option value="replacement-part">Replacement part</option><option value="capital-improvement-candidate">Capital improvement candidate</option><option value="new-asset-acquisition">New asset acquisition</option><option value="needs-accountant-review">Needs accountant review</option></select></label>
          <label>Tax<input type="number" min="0" step=".01" value={tax} onChange={(event) => setTax(event.target.value)} /></label>
          <label>Payment method<input value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} placeholder="Card, cash, check…" /></label>
          <label>Payment account<input value={paymentAccount} onChange={(event) => setPaymentAccount(event.target.value)} /></label>
          <label>Description<input value={description} onChange={(event) => setDescription(event.target.value)} /></label>
          <div className="allocation-editor"><div><b>Split allocations</b><button type="button" className="control control-secondary control-touch" onClick={addAllocation}><Plus />Add split</button></div>{allocations.map((item, index) => <section key={item.id}><label>Asset<select value={item.assetId} onChange={(event) => updateAllocation(item.id, { assetId: event.target.value })}><option value="">General farm / no asset</option>{assets.map((asset) => <option value={asset.id} key={asset.id}>{asset.name}</option>)}</select></label><label>Maintenance plan<select value={item.maintenancePlanId} onChange={(event) => updateAllocation(item.id, { maintenancePlanId: event.target.value, maintenanceHistoryId: "" })}><option value="">No maintenance plan</option>{maintenancePlans.filter((plan) => !item.assetId || plan.assetId === item.assetId).map((plan) => <option value={plan.id} key={plan.id}>{plan.title}</option>)}</select></label><label>Maintenance history<select value={item.maintenanceHistoryId} onChange={(event) => updateAllocation(item.id, { maintenanceHistoryId: event.target.value })}><option value="">No completed maintenance</option>{maintenanceHistory.filter((entry) => (!item.assetId || entry.assetId === item.assetId) && (!item.maintenancePlanId || entry.planId === item.maintenancePlanId)).map((entry) => <option value={entry.id} key={entry.id}>{entry.completedAt.slice(0, 10)} · {entry.notes || entry.id}</option>)}</select></label><label>Receipt line<select value={item.receiptLineItemId} onChange={(event) => updateAllocation(item.id, { receiptLineItemId: event.target.value })}><option value="">Whole receipt / manual split</option>{lineItems.map((line) => <option value={line.id} key={line.id}>{line.description} · ${line.amount}</option>)}</select></label><label>Operational category<select value={item.categoryId} onChange={(event) => updateAllocation(item.id, { categoryId: event.target.value })}>{assetRegistry.expenseCategories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label><label>Amount<input type="number" min="0" step=".01" value={item.amount} onChange={(event) => updateAllocation(item.id, { amount: event.target.value })} /></label><label>Farm use %<input type="number" min="0" max="100" value={item.businessUsePercent} onChange={(event) => updateAllocation(item.id, { businessUsePercent: Number(event.target.value) })} /></label>{allocations.length > 1 && <button type="button" aria-label={`Remove allocation ${index + 1}`} onClick={() => setAllocations((current) => current.filter((value) => value.id !== item.id))}><Trash2 /></button>}</section>)}</div>
        </details>
      </div>
      {duplicates.length > 0 && <div className="duplicate-warning"><b>Possible duplicate receipt</b>{duplicates.map((item) => <small key={item}>{item}</small>)}</div>}
      {status && <p className="property-status">{processing && <LoaderCircle />}{status}</p>}
      {error && <p className="form-error">{error}</p>}
      <div className="modal-actions"><button type="button" className="calm-secondary" onClick={() => setAddingExpense(false)}>Cancel</button><button data-process-action className="calm-primary primary save-expense" disabled={processing}>{processing ? "Processing receipt…" : "Save"}</button></div>
    </form></div>, document.body)}
    {addingAsset && financialAccess && createPortal(<div className="modal-backdrop" onMouseDown={() => setAddingAsset(false)}><form ref={assetDialogRef} className="modal asset-modal calm-sheet" role="dialog" aria-modal="true" aria-label="Add item" tabIndex={-1} onSubmit={addAsset} onMouseDown={(event) => event.stopPropagation()}>
      <button className="modal-close" type="button" aria-label="Close asset editor" onClick={() => setAddingAsset(false)}><X /></button>
      <h2>Add item</h2>
      <div className="calm-sheet-fields">
        <label>Name<input value={assetName} onChange={(event) => setAssetName(event.target.value)} required placeholder="e.g. Ford 8N" /></label>
        <fieldset><legend>Place or gear?</legend><div className="calm-choice"><button type="button" aria-pressed={itemKind === "place"} onClick={() => setItemKind("place")}>Place</button><button type="button" aria-pressed={itemKind === "gear"} onClick={() => setItemKind("gear")}>Gear</button></div></fieldset>
        <details className="asset-editor-advanced"><summary>More details</summary>
          <p>Location, ownership, lifecycle, purchase history, and type-specific attributes can be recorded now or completed later.</p>
          {itemKind === "place" ? <label>Type<select value={placeType} onChange={(event) => setPlaceType(event.target.value)}><option value="paddock">Paddock</option><option value="barn">Barn</option><option value="garden">Garden</option><option value="pasture">Pasture</option><option value="other">Other</option></select></label> : <>
            <label>Category<select value={assetCategory} onChange={(event) => { setAssetCategory(event.target.value); setAssetTypeId(""); }}>{assetRegistry.categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
            <label>Asset type<select value={assetTypeId} onChange={(event) => { setAssetTypeId(event.target.value); setAssetAttributes({}); }}><option value="">Choose type</option>{availableTypes.map((type) => <option value={type.id} key={type.id}>{type.name}</option>)}</select></label>
            <label>Location<input value={assetLocation} onChange={(event) => setAssetLocation(event.target.value)} placeholder="e.g. Main Barn / Bay 2" /></label>
            {financialAccess && <label>Ownership<select value={assetOwnership} onChange={(event) => setAssetOwnership(event.target.value)}>{assetRegistry.ownership.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
            <label>Lifecycle status<select value={assetLifecycle} onChange={(event) => setAssetLifecycle(event.target.value)}>{assetRegistry.lifecycle.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
            {financialAccess && <label>Acquisition date<input type="date" value={assetAcquisitionDate} onChange={(event) => setAssetAcquisitionDate(event.target.value)} /></label>}
            {financialAccess && <label>Acquisition cost<input type="number" min="0" step=".01" value={assetCost} onChange={(event) => setAssetCost(event.target.value)} /></label>}
            {assetType?.fields.map((id) => { const field = assetRegistry.fieldById.get(id)!; return <label key={id}>{field.name}<input type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} value={assetAttributes[id] ?? ""} onChange={(event) => setAssetAttributes((current) => ({ ...current, [id]: event.target.value }))} /></label>; })}
          </>}
        </details>
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="modal-actions"><button data-process-action type="button" onClick={() => setAddingAsset(false)}>Cancel</button><button data-process-action className="primary">Save</button></div>
    </form></div>, document.body)}
  </div>;
}
