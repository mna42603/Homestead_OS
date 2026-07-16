
import type { DimensionMap } from "./agricultureMeasurements";
export type GrowingAreaStatus="active"|"planned"|"inactive";
export type GrowingArea={id:string;homesteadId:string;name:string;typeId:string;configurationSchemaVersion:number;status:GrowingAreaStatus;dimensions:DimensionMap;quantity:number;attributes:Record<string,unknown>;mapLocation?:{latitude:number;longitude:number};userOverrides:Record<string,unknown>;createdAt:string;updatedAt:string};
const key="hearthland.garden.growing-areas.v1";
export function loadGrowingAreas():GrowingArea[]{try{const value=localStorage.getItem(key);return value?JSON.parse(value) as GrowingArea[]:[]}catch{return[]}}
export function saveGrowingAreas(values:GrowingArea[]){localStorage.setItem(key,JSON.stringify(values))}
export function serializeGrowingArea(value:GrowingArea){return JSON.stringify(value)}
export function deserializeGrowingArea(value:string){return JSON.parse(value) as GrowingArea}
