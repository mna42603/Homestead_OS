import { useCallback, useEffect, useRef, useState } from "react";
import type { DataRecord, WorkQueryInput } from "./dataPlatform";
import { productionDataPlatform } from "./dataPlatformRuntime";

const workEvents = ["hearthland-task-change", "hearthland-calendar-change", "hearthland-schedule-change", "hearthland-assets-change", "hearthland-land-change"];
type PageState<T> = { key: string; items: T[]; cursor: string | null; loading: boolean; error: string };

/** A display projection, deliberately separate from complete editable collections. */
export function useWorkPage<T extends { id: string }>(query: WorkQueryInput, legacy: () => T[], map: (record: DataRecord) => T) {
  const paged = productionDataPlatform.usesPagedWork;
  const key = JSON.stringify(query);
  const legacyRef = useRef(legacy), mapRef = useRef(map);
  legacyRef.current = legacy; mapRef.current = map;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<PageState<T>>(() => ({ key, items: paged ? [] : legacy(), cursor: null, loading: paged, error: "" }));
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    workEvents.forEach(event => window.addEventListener(event, refresh));
    return () => workEvents.forEach(event => window.removeEventListener(event, refresh));
  }, [refresh]);
  const fetchPage = useCallback(async (cursor: string | null, append: boolean, currentGeneration: number) => {
    if (busy.current) return;
    busy.current = true;
    const request = new AbortController(); controller.current = request;
    setState(previous => ({ key, items: append && previous.key === key ? previous.items : [], cursor, loading: true, error: "" }));
    try {
      const page = await productionDataPlatform.queryWork({ ...JSON.parse(key), ...(cursor ? { afterId: cursor } : {}) }, request.signal);
      if (generation.current !== currentGeneration || request.signal.aborted) return;
      if (page.nextCursor && page.nextCursor === cursor) throw new Error("The next work page did not advance. Refresh to try again.");
      const items = page.items.map(mapRef.current);
      setState(previous => ({ key, items: [...new Map([...(append && previous.key === key ? previous.items : []), ...items].map(item => [item.id, item])).values()], cursor: page.nextCursor, loading: false, error: "" }));
    } catch (error) {
      if (generation.current === currentGeneration && !request.signal.aborted) setState(previous => ({ ...previous, loading: false, error: error instanceof Error ? error.message : "Work could not load. Retry this page." }));
    } finally { if (generation.current === currentGeneration) busy.current = false; }
  }, [key]);
  useEffect(() => {
    controller.current?.abort();
    const current = ++generation.current; busy.current = false;
    if (!paged) setState({ key, items: legacyRef.current(), cursor: null, loading: false, error: "" });
    else void fetchPage(null, false, current);
    return () => { controller.current?.abort(); generation.current++; busy.current = false; };
  }, [key, paged, revision, fetchPage]);
  const visible = state.key === key ? state : { key, items: [] as T[], cursor: null, loading: true, error: "" };
  return { ...visible, paged, hasMore: Boolean(visible.cursor), refresh, loadMore: () => { if (visible.cursor) void fetchPage(visible.cursor, true, generation.current); }, retry: () => void fetchPage(visible.cursor, Boolean(visible.items.length), generation.current) };
}

export function WorkPageControls({ page, label = "records" }: { page: { loading: boolean; error: string; hasMore: boolean; loadMore(): void; retry(): void }; label?: string }) {
  return <div className="work-page-controls" aria-live="polite">
    {page.loading && <p role="status">Loading {label}…</p>}
    {page.error && <p role="alert">{page.error} <button onClick={page.retry}>Retry {label}</button></p>}
    {!page.error && page.hasMore && <button disabled={page.loading} onClick={page.loadMore}>Load more {label}</button>}
  </div>;
}
