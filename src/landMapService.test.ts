// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from "vitest";
import {MAP_MAX_SCALE,USGS_MAX_IMAGE_SIZE,boundsAround,cachedBaselineImage,clampMapView,coordinateFromPixel,detailImageryUrl,imagerySizeForBounds,mapWidthMilesForAcres,overlayPlacement,pixelFromCoordinate,screenToImagePixel,usgsNaipImageUrl,visibleMapBounds,zoomMapView} from "./landMapService";
import { recordProviderConsent } from "./application/externalAdapters";
describe("land map service",()=>{
  afterEach(()=>{localStorage.clear();vi.restoreAllMocks()});
  it("centers the requested extent",()=>{const b=boundsAround(35,-90,1);expect((b.west+b.east)/2).toBeCloseTo(-90);expect((b.south+b.north)/2).toBeCloseTo(35)});
  it("builds one direct USGS image request",()=>{const u=new URL(usgsNaipImageUrl({west:-91,south:34,east:-90,north:35}));expect(u.hostname).toBe("imagery.nationalmap.gov");expect(u.searchParams.get("f")).toBe("image");expect(u.searchParams.get("bboxSR")).toBe("4326")});
  it("round trips coordinates",()=>{const b={west:-91,south:34,east:-90,north:35};const c=coordinateFromPixel(700,450,1400,900,b);expect(c).toEqual([-90.5,34.5]);expect(pixelFromCoordinate(c,1400,900,b)).toEqual([700,450])});
  it("keeps a north-up view inside the loaded image",()=>{expect(clampMapView({scale:2,offsetX:10000,offsetY:-10000},1400,900)).toEqual({scale:2,offsetX:700,offsetY:-450});expect(screenToImagePixel(700,450,1400,900,{scale:2,offsetX:0,offsetY:0})).toEqual([700,450])});
  it("allows deep zoom for bed-scale placement and keeps coordinates aligned",()=>{
    expect(clampMapView({scale:100,offsetX:0,offsetY:0},1400,900).scale).toBe(MAP_MAX_SCALE);
    const zoomed=zoomMapView({scale:8,offsetX:0,offsetY:0},1.25,1400,900);
    expect(zoomed.scale).toBe(10);
    const bounds={west:-95.7,south:33.02,east:-95.5,north:33.22};
    const visible=visibleMapBounds(bounds,{scale:16,offsetX:0,offsetY:0},1400,900,0);
    expect(visible.east-visible.west).toBeLessThan(bounds.east-bounds.west);
    expect((visible.west+visible.east)/2).toBeCloseTo(-95.6);
    const size=imagerySizeForBounds(visible);
    expect(Math.max(size.width,size.height)).toBe(USGS_MAX_IMAGE_SIZE);
    const overlay=overlayPlacement(visible,bounds,1400,900);
    expect(overlay.width).toBeGreaterThan(0);
    expect(overlay.height).toBeGreaterThan(0);
    const detail=detailImageryUrl({version:1,center:{latitude:33.12,longitude:-95.6,accuracyMeters:null,label:"Farm"},bounds,widthMiles:1,imageUrl:"https://example.test/aerial.png",createdAt:"2026-07-19T00:00:00.000Z"},{scale:16,offsetX:0,offsetY:0});
    expect(detail?.url).toContain("imagery.nationalmap.gov");
    const center=coordinateFromPixel(700,450,1400,900,bounds);
    expect(pixelFromCoordinate(center,1400,900,bounds)[0]).toBeCloseTo(700);
  });
  it("adds generous acreage-based working room",()=>{expect(mapWidthMilesForAcres(30)).toBe(.75);expect(mapWidthMilesForAcres(100)).toBeGreaterThan(.98);expect(mapWidthMilesForAcres(500)).toBeGreaterThan(2.2)});
  it("uses the declared adapter when browser caching is unavailable",async()=>{recordProviderConsent("usgs_imagery");const fetcher=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response("image",{status:200}));const objectUrl=vi.spyOn(URL,"createObjectURL").mockReturnValue("blob:map");await expect(cachedBaselineImage("https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage")).resolves.toBe("blob:map");expect(fetcher).toHaveBeenCalledOnce();expect(objectUrl).toHaveBeenCalledOnce()});
});