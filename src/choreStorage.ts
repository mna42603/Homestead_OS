import type { Chore } from "./App";
const key="homestead.chores.v1";
export function parseChores(value:string): Chore[]|null { try { const parsed=JSON.parse(value); if(!Array.isArray(parsed)) return null; if(parsed.some((x)=>!x||typeof x.id!=="number"||typeof x.title!=="string"||typeof x.done!=="boolean")) return null; return parsed as Chore[]; } catch { return null; } }
export function loadChores(fallback:Chore[]):Chore[]{ const raw=localStorage.getItem(key); return raw ? (parseChores(raw) ?? fallback) : fallback; }
export function saveChores(chores:Chore[]){ localStorage.setItem(key,JSON.stringify(chores)); }
