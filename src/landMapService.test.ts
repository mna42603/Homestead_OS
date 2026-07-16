import {describe,expect,it} from "vitest";
import {boundsAround,clampMapView,coordinateFromPixel,mapWidthMilesForAcres,pixelFromCoordinate,screenToImagePixel,usgsNaipImageUrl} from "./landMapService";
describe("land map service",()=>{
  it("centers the requested extent",()=>{const b=boundsAround(35,-90,1);expect((b.west+b.east)/2).toBeCloseTo(-90);expect((b.south+b.north)/2).toBeCloseTo(35)});
  it("builds one direct USGS image request",()=>{const u=new URL(usgsNaipImageUrl({west:-91,south:34,east:-90,north:35}));expect(u.hostname).toBe("imagery.nationalmap.gov");expect(u.searchParams.get("f")).toBe("image");expect(u.searchParams.get("bboxSR")).toBe("4326")});
  it("round trips coordinates",()=>{const b={west:-91,south:34,east:-90,north:35};const c=coordinateFromPixel(700,450,1400,900,b);expect(c).toEqual([-90.5,34.5]);expect(pixelFromCoordinate(c,1400,900,b)).toEqual([700,450])});
  it("keeps a north-up view inside the loaded image",()=>{expect(clampMapView({scale:2,offsetX:10000,offsetY:-10000},1400,900)).toEqual({scale:2,offsetX:700,offsetY:-450});expect(screenToImagePixel(700,450,1400,900,{scale:2,offsetX:0,offsetY:0})).toEqual([700,450])});
  it("adds generous acreage-based working room",()=>{expect(mapWidthMilesForAcres(30)).toBe(.75);expect(mapWidthMilesForAcres(100)).toBeGreaterThan(.98);expect(mapWidthMilesForAcres(500)).toBeGreaterThan(2.2)});
});