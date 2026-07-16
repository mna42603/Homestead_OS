
import { agricultureRegistry } from "./agricultureConfig";
import { loadHomesteadProfile } from "./homesteadProfile";
export type ClimateProfile={latitude:number|null;longitude:number|null;hardinessZone:string;zoneNumber:number|null;zoneBand:string;averageLastSpringFrost:string;averageFirstFallFrost:string;medianGrowingSeasonDays:number|null;source:{provider:string;description:string};calculatedAt:string;overrides:Partial<Omit<ClimateProfile,"source"|"calculatedAt"|"overrides">>};
const key="hearthland.garden.climate.v1";
export function zoneParts(zone:string){const match=zone.toLowerCase().match(/(\d{1,2})([ab])?/);return{number:match?Number(match[1]):null,band:match?.[2]??""}}
function dateFor(monthDay:string){return`${new Date().getFullYear()}-${monthDay}`}
export function deriveClimateProfile():ClimateProfile{try{const saved=localStorage.getItem(key);if(saved)return JSON.parse(saved) as ClimateProfile}catch{}const home=loadHomesteadProfile(),parts=zoneParts(home.hardinessZone),rule=parts.number?agricultureRegistry.climate.defaultsByZone.find((item)=>parts.number!>=item.zoneMin&&parts.number!<=item.zoneMax):undefined;return{latitude:home.latitude,longitude:home.longitude,hardinessZone:home.hardinessZone,zoneNumber:parts.number,zoneBand:parts.band,averageLastSpringFrost:rule?dateFor(rule.lastSpringFrost):"",averageFirstFallFrost:rule?dateFor(rule.firstFallFrost):"",medianGrowingSeasonDays:rule?.growingSeasonDays??null,source:{provider:"Homestead setup + configuration estimate",description:"Zone-based planning estimate; replace with local frost observations when available."},calculatedAt:new Date().toISOString(),overrides:{}}}
export function saveClimateProfile(value:ClimateProfile){localStorage.setItem(key,JSON.stringify(value))}
export function effectiveClimate(value:ClimateProfile){return{...value,...value.overrides}}
