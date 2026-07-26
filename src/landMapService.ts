import { productionDataPlatform } from "./dataPlatformRuntime";
import { invokeExternalAdapter } from "./application/externalAdapters";
export type MapCenter = { latitude:number; longitude:number; accuracyMeters:number|null; label:string };
export type MapBounds = { west:number; south:number; east:number; north:number };
export type MapView = { scale:number; offsetX:number; offsetY:number };
export type LandMapBaseline = { version:1; center:MapCenter; bounds:MapBounds; widthMiles:number; imageUrl:string; createdAt:string; view?:MapView; propertyAcres?:number };
const baselineKey="hearthland.land.baseline.v1";
const imageryEndpoint="https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage";

export function boundsAround(latitude:number,longitude:number,widthMiles:number,aspect=14/9):MapBounds{
  const halfWidth=widthMiles/2, halfHeight=halfWidth/aspect;
  const latDegrees=halfHeight/69;
  const lonDegrees=halfWidth/Math.max(1,69.172*Math.cos(latitude*Math.PI/180));
  return {west:longitude-lonDegrees,south:latitude-latDegrees,east:longitude+lonDegrees,north:latitude+latDegrees};
}
export function usgsNaipImageUrl(bounds:MapBounds,width=1400,height=900):string{
  const url=new URL(imageryEndpoint);
  url.searchParams.set("bbox",[bounds.west,bounds.south,bounds.east,bounds.north].join(","));
  url.searchParams.set("bboxSR","4326"); url.searchParams.set("imageSR","4326");
  url.searchParams.set("size",[width,height].join(",")); url.searchParams.set("format","jpgpng");
  url.searchParams.set("interpolation","RSP_BilinearInterpolation"); url.searchParams.set("f","image");
  return url.toString();
}
type CensusResponse = { result?: { addressMatches?: Array<{ matchedAddress?: string; coordinates?: { x?: number; y?: number } }> } };

async function censusJson(url: URL): Promise<CensusResponse> {
  url.searchParams.set("format", "json");
  const response = await invokeExternalAdapter({ providerId:"census_geocoder", url:url.toString() });
  if (!response.ok) throw new Error("The address service could not be reached. Try phone GPS instead.");
  return await response.json() as CensusResponse;
}
export async function geocodeCensusAddress(address:string):Promise<MapCenter>{
  const url=new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
  url.searchParams.set("address",address.trim());
  url.searchParams.set("benchmark","Public_AR_Current");
  const data=await censusJson(url);
  const match=data.result?.addressMatches?.[0], latitude=match?.coordinates?.y, longitude=match?.coordinates?.x;
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude))throw new Error("No precise address match was found. Include street, city, state, and ZIP, or use phone GPS.");
  return {latitude:latitude as number,longitude:longitude as number,accuracyMeters:null,label:match?.matchedAddress||address.trim()};
}
export async function cachedBaselineImage(url:string,force=false):Promise<string>{
  const cache="caches" in window?await caches.open("hearthland-land-imagery-v1"):null;
  if(force&&cache)await cache.delete(url);
  let response=cache?await cache.match(url):undefined;
  if(!response){const fetched=await invokeExternalAdapter({providerId:"usgs_imagery",url});if(!fetched.ok)throw new Error("USGS aerial imagery did not respond.");if(cache)await cache.put(url,fetched.clone());response=fetched;}
  return URL.createObjectURL(await response.blob());
}export function readLandMapBaseline():LandMapBaseline|null{try{return productionDataPlatform.readDocument<LandMapBaseline>("property",baselineKey)??JSON.parse(localStorage.getItem(baselineKey)??"null") as LandMapBaseline|null}catch{return null}}
export function saveLandMapBaseline(value:LandMapBaseline):void{if(!productionDataPlatform.writeDocument("property",baselineKey,"land-map-baseline",value))localStorage.setItem(baselineKey,JSON.stringify(value));window.dispatchEvent(new Event("hearthland-land-change"))}
export function mapWidthMilesForAcres(acres:number):number{
  const safeAcres=Math.min(10000,Math.max(1,Number.isFinite(acres)?acres:30));
  const squareParcelWidth=Math.sqrt(safeAcres/640);
  return Math.max(.75,squareParcelWidth*2.5);
}
export function clampMapView(view:MapView,width:number,height:number):MapView{
  const scale=Math.min(8,Math.max(1,view.scale));
  const maxX=(scale-1)*width/2, maxY=(scale-1)*height/2;
  return {scale,offsetX:Math.min(maxX,Math.max(-maxX,view.offsetX)),offsetY:Math.min(maxY,Math.max(-maxY,view.offsetY))};
}
export function screenToImagePixel(x:number,y:number,width:number,height:number,view:MapView):[number,number]{
  return [(x-width/2-view.offsetX)/view.scale+width/2,(y-height/2-view.offsetY)/view.scale+height/2];
}
export function mapViewTransform(view:MapView):string{
  return "translate("+view.offsetX+"px, "+view.offsetY+"px) scale("+view.scale+")";
}
export function coordinateFromPixel(x:number,y:number,width:number,height:number,b:MapBounds):[number,number]{return [b.west+x/width*(b.east-b.west),b.north-y/height*(b.north-b.south)]}
export function pixelFromCoordinate(c:[number,number],width:number,height:number,b:MapBounds):[number,number]{return [(c[0]-b.west)/(b.east-b.west)*width,(b.north-c[1])/(b.north-b.south)*height]}
