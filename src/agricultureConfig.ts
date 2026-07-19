
import { parse } from "yaml";
import { z } from "zod";
import manifestRaw from "../config/agriculture/config-manifest.yaml?raw";
import categoriesRaw from "../config/agriculture/growing-area-categories.yaml?raw";
import typesRaw from "../config/agriculture/growing-area-types.yaml?raw";
import fieldsRaw from "../config/agriculture/fields.yaml?raw";
import mediaRaw from "../config/agriculture/growing-media.yaml?raw";
import coveringsRaw from "../config/agriculture/coverings.yaml?raw";
import heatingRaw from "../config/agriculture/heating-methods.yaml?raw";
import coolingRaw from "../config/agriculture/cooling-methods.yaml?raw";
import ventilationRaw from "../config/agriculture/ventilation-methods.yaml?raw";
import irrigationRaw from "../config/agriculture/irrigation-methods.yaml?raw";
import protectionRaw from "../config/agriculture/protection-methods.yaml?raw";
import cropsRaw from "../config/agriculture/crops.yaml?raw";
import varietiesRaw from "../config/agriculture/plant-varieties.yaml?raw";
import propagationRaw from "../config/agriculture/propagation-methods.yaml?raw";
import coverCropsRaw from "../config/agriculture/cover-crops.yaml?raw";
import applicabilityRegionsRaw from "../config/agriculture/applicability-regions.yaml?raw";
import suitabilityRaw from "../config/agriculture/suitability-rules.yaml?raw";
import climateRaw from "../config/agriculture/climate-rules.yaml?raw";
import timingRaw from "../config/agriculture/timing-rules.yaml?raw";
import unitsRaw from "../config/agriculture/units.yaml?raw";

export type ConfigOption = { id: string; name: string };
export type FieldDefinition = { id: string; name: string; type: "boolean"|"text"|"number"|"select"|"multiselect"|"measurement"|"date"|"month-range"|"coordinate"; optionSet?: string; options?: ConfigOption[]; unitKind?: string; defaultUnit?: string; minimum?: number; maximum?: number; step?: number; suffix?: string; default?: unknown; visibleWhen?: { fieldId: string; equals: unknown } };
export type GrowingAreaCategory = { id: string; name: string; description?: string; enabled?: boolean };
export type GrowingAreaType = { id: string; name: string; categoryId: string; description?: string; measurementModel: string; supportedShapes: string[]; requiredDimensions: string[]; quantitySupport: boolean; requiredFields: string[]; optionalFields: string[]; compatibilityTags: string[]; enabled?: boolean; deprecated?: boolean; replacementId?: string };
export type NumberRange = [number, number];
export type TemperatureRange = { minimum: number; maximum: number; unit: "F" | "C" };
export type CropDefinition = { id: string; name: string; scientificName: string; lifecycle: "annual"|"perennial"; cropGroup: string; compatibleTags: string[]; minimumSoilDepthIn?: number; preferredSoilDepthIn?: number; minimumContainerGallons?: number; sunlightMinimumHours: number; sunlightPreferredHours: number; preferredPh: NumberRange; frostTolerance: string; preferredTemperatureF: NumberRange; absoluteTemperatureF: NumberRange; daysToMaturity?: NumberRange; hardinessZones?: NumberRange; trellisRecommended?: boolean; propagationMethodIds?: string[]; germinationDays?: NumberRange; seedlingDays?: NumberRange; hardeningDays?: NumberRange; germinationTemperature?: TemperatureRange; photoperiod?: { minimumHours?: number; maximumHours?: number } };
export type PlantCatalogCategory = "produce" | "fruit" | "herb-spice" | "flower" | "perennial";
export type PropagationMethod = ConfigOption & { description: string };
export type ApplicabilityRegion = ConfigOption & { hemispheres: Array<"north" | "south"> };
export type PlantVariety = { id: string; plantId: string; name: string; propagationMethodIds: string[]; applicabilityRegionIds: string[]; schedulingOverrides: Record<string, unknown> };
export type CoverCropDefinition = { id: string; name: string; scientificName: string; functionalGroups: string[]; goals: string[]; propagationMethodIds: string[]; applicabilityRegionIds: string[]; germinationDays: NumberRange; emergenceDays?: NumberRange; establishmentDays: NumberRange; sowingLeadBeforeFirstFrostDays: NumberRange; germinationTemperature: TemperatureRange; winterBehavior: "winter-kill" | "winter-hardy" | "variable"; winterKillAfterFrostDays?: NumberRange; terminationMethods: Array<"winter-kill" | "mechanical" | "chemical" | "planting-green"> };
export type CatalogPlant = CropDefinition & { catalogCategory: PlantCatalogCategory; propagationMethodIds: string[]; applicabilityRegionIds: string[] };
export type EvaluatorConfig = { id: string; enabled: boolean; weight: number };
export type TierConfig = { id: string; name: string; minimumScore: number; phrase: string };
export type UnitDefinition = { id: string; name: string; toBase?: number };
export type UnitKind = { baseUnit: string; units: UnitDefinition[] };
export type ClimateDefault = { zoneMin:number; zoneMax:number; lastSpringFrost:string; firstFallFrost:string; growingSeasonDays:number };
export type EnvironmentTimingProfile = { id: "open" | "protected" | "cold-frame" | "tunnel" | "unheated-greenhouse" | "heated-greenhouse" | "indoor"; name: string; springExtensionDays: NumberRange; fallExtensionDays: NumberRange; frostIndependent: boolean };
export type FrostToleranceProfile = { id: string; springOffsetDays: NumberRange; fallToleranceDays: NumberRange };
export type TimingRules = { version: string; dateSemantics: "local-date-only"; environmentProfiles: EnvironmentTimingProfile[]; frostToleranceProfiles: FrostToleranceProfile[] };
export type AgricultureSource = { manifest: unknown; categories: GrowingAreaCategory[]; types: GrowingAreaType[]; fields: FieldDefinition[]; optionSets: Array<{id:string;options:ConfigOption[]}>; crops: CropDefinition[]; varieties: PlantVariety[]; propagationMethods: PropagationMethod[]; coverCrops: CoverCropDefinition[]; applicabilityRegions: ApplicabilityRegion[]; suitability: {evaluators:EvaluatorConfig[];tiers:TierConfig[];explanations:Record<string,string>}; climate:{defaultsByZone:ClimateDefault[]}; timing: TimingRules; units:Record<string,UnitKind> };
export type AgricultureRegistry = ReturnType<typeof buildAgricultureRegistry>;

const manifestSchema = z.object({ schemaVersion:z.number().int().positive(), datasetVersion:z.union([z.string(),z.number()]), files:z.record(z.string(),z.string()) });
const entitySchema = z.object({ id:z.string().min(1), name:z.string().min(1) }).passthrough();
const raw = <T,>(value:string) => parse(value) as T;
const optionSets = [mediaRaw,coveringsRaw,heatingRaw,coolingRaw,ventilationRaw,irrigationRaw,protectionRaw].map((value)=>raw<{id:string;options:ConfigOption[]}>(value));
export const agricultureSource:AgricultureSource={manifest:raw(manifestRaw),categories:raw(categoriesRaw),types:raw(typesRaw),fields:raw(fieldsRaw),optionSets,crops:raw(cropsRaw),varieties:raw(varietiesRaw),propagationMethods:raw(propagationRaw),coverCrops:raw(coverCropsRaw),applicabilityRegions:raw(applicabilityRegionsRaw),suitability:raw(suitabilityRaw),climate:raw(climateRaw),timing:raw(timingRaw),units:raw(unitsRaw)};

function unique<T extends {id:string}>(values:T[], label:string){const seen=new Set<string>();for(const value of values){entitySchema.parse(value);if(seen.has(value.id))throw new Error(`Duplicate ${label} ID: ${value.id}`);seen.add(value.id)}return seen}
function requireRef(id:string,set:Set<string>,label:string){if(!set.has(id))throw new Error(`Unknown ${label}: ${id}`)}
const evaluatorIds=new Set(["growingMethodCompatibility","hardinessZoneForPerennials","frostWindowForAnnuals","sunlight","soilDepth","containerVolume","maintainedTemperature","soilPh"]);

export function buildAgricultureRegistry(source:AgricultureSource){
  const manifest=manifestSchema.parse(source.manifest);
  const categoryIds=unique(source.categories,"category"),typeIds=unique(source.types,"growing-area type"),fieldIds=unique(source.fields,"field"),optionSetIds=unique(source.optionSets,"option set"),cropIds=unique(source.crops,"crop"),varietyIds=unique(source.varieties,"variety"),propagationIds=unique(source.propagationMethods,"propagation method"),coverCropIds=unique(source.coverCrops,"cover crop"),regionIds=unique(source.applicabilityRegions,"applicability region");
  for(const type of source.types){requireRef(type.categoryId,categoryIds,"category reference");for(const field of [...type.requiredFields,...type.optionalFields])requireRef(field,fieldIds,"field reference");if(type.replacementId)requireRef(type.replacementId,typeIds,"replacement type")}
  for(const field of source.fields){if(field.optionSet)requireRef(field.optionSet,optionSetIds,"option set");if(field.visibleWhen)requireRef(field.visibleWhen.fieldId,fieldIds,"conditional field")}
  const knownTags=new Set(source.types.flatMap((type)=>type.compatibilityTags));for(const crop of source.crops)for(const tag of crop.compatibleTags)requireRef(tag,knownTags,"compatibility tag");
  for(const variety of source.varieties){requireRef(variety.plantId,cropIds,"variety plant");for(const id of variety.propagationMethodIds)requireRef(id,propagationIds,"variety propagation method");for(const id of variety.applicabilityRegionIds)requireRef(id,regionIds,"variety applicability region")}
  for(const crop of source.crops) for(const id of crop.propagationMethodIds ?? []) requireRef(id,propagationIds,"crop propagation method");
  for(const cover of source.coverCrops){for(const id of cover.propagationMethodIds)requireRef(id,propagationIds,"cover-crop propagation method");for(const id of cover.applicabilityRegionIds)requireRef(id,regionIds,"cover-crop applicability region")}
  for(const evaluator of source.suitability.evaluators)requireRef(evaluator.id,evaluatorIds,"named evaluator");
  const knownUnits=new Set(Object.values(source.units).flatMap((kind)=>kind.units.map((unit)=>unit.id)));for(const field of source.fields)if(field.defaultUnit)requireRef(field.defaultUnit,knownUnits,"unit");
  const dependencies=new Map(source.fields.filter((field)=>field.visibleWhen).map((field)=>[field.id,field.visibleWhen!.fieldId]));for(const start of dependencies.keys()){const seen=new Set<string>();let cursor:string|undefined=start;while(cursor&&dependencies.has(cursor)){if(seen.has(cursor))throw new Error(`Circular field dependency involving ${start}`);seen.add(cursor);cursor=dependencies.get(cursor)}}
  const catalogPlants:CatalogPlant[]=source.crops.map((crop)=>({...crop,catalogCategory:crop.lifecycle==="perennial"?(crop.cropGroup==="fruit"?"fruit":"perennial"):crop.cropGroup==="herb-spice"?"herb-spice":crop.cropGroup==="flower"?"flower":"produce",propagationMethodIds:crop.propagationMethodIds ?? (crop.lifecycle==="perennial"?["purchased-transplant","vegetative","perennial-establishment"]:crop.cropGroup==="root"?["direct-sow","succession"]:["direct-sow","indoor-seed-start","transplant","purchased-transplant"]),applicabilityRegionIds:["north-america","south-america"]}));
  const categoryById=new Map(source.categories.map((value)=>[value.id,value]));const typeById=new Map(source.types.map((value)=>[value.id,value]));const fieldById=new Map(source.fields.map((value)=>[value.id,value]));const optionSetById=new Map(source.optionSets.map((value)=>[value.id,value.options]));const cropById=new Map(source.crops.map((value)=>[value.id,value]));
  return Object.freeze({schemaVersion:manifest.schemaVersion,datasetVersion:String(manifest.datasetVersion),categories:Object.freeze(source.categories),types:Object.freeze(source.types),fields:Object.freeze(source.fields),crops:Object.freeze(source.crops),plants:Object.freeze(catalogPlants),varieties:Object.freeze(source.varieties),propagationMethods:Object.freeze(source.propagationMethods),coverCrops:Object.freeze(source.coverCrops),applicabilityRegions:Object.freeze(source.applicabilityRegions),suitability:Object.freeze(source.suitability),climate:Object.freeze(source.climate),timing:Object.freeze(source.timing),units:Object.freeze(source.units),categoryById,typeById,fieldById,optionSetById,cropById,plantById:new Map(catalogPlants.map((value)=>[value.id,value])),varietyById:new Map(source.varieties.map((value)=>[value.id,value])),propagationMethodById:new Map(source.propagationMethods.map((value)=>[value.id,value])),coverCropById:new Map(source.coverCrops.map((value)=>[value.id,value])),applicabilityRegionById:new Map(source.applicabilityRegions.map((value)=>[value.id,value])),cropIds,varietyIds,coverCropIds});
}

export const agricultureRegistry=buildAgricultureRegistry(agricultureSource);
export function fieldOptions(field:FieldDefinition){return field.options??(field.optionSet?agricultureRegistry.optionSetById.get(field.optionSet):[])??[]}
export function visibleFields(type:GrowingAreaType,attributes:Record<string,unknown>){return [...type.requiredFields,...type.optionalFields].map((id)=>agricultureRegistry.fieldById.get(id)!).filter((field)=>!field.visibleWhen||attributes[field.visibleWhen.fieldId]===field.visibleWhen.equals)}
