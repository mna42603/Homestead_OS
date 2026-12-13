import { describe,it,expect } from "vitest";
import { atlasTreeProtected,atlasClearableTrees } from "./propertyAtlas";
import { featureGeometryForKind,type LandFeature } from "./landModel";
const tree={id:"t",kind:"tree",active:true,geometry:{type:"Point",coordinates:[0,0]}} as LandFeature;
const zip={id:"z",kind:"zipline",active:true,geometry:{type:"LineString",coordinates:[[0,0],[0.01,0]]}} as LandFeature;
const area={kind:"planned-clearing",geometry:{type:"Polygon",coordinates:[[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]]]}} as LandFeature;
describe("property atlas",()=>{
 it("protects trees near zipline endpoints",()=>expect(atlasTreeProtected(tree,[zip])).toBe(true));
 it("excludes protected trees from clearing",()=>expect(atlasClearableTrees(area,[tree,zip])).toEqual([]));
 it("finds unprotected trees inside clearing",()=>expect(atlasClearableTrees(area,[tree])).toEqual([tree]));
 it("assigns feature geometries",()=>{expect(featureGeometryForKind("trail")).toBe("LineString");expect(featureGeometryForKind("spring")).toBe("Point");expect(featureGeometryForKind("planned-clearing")).toBe("Polygon");});
});
