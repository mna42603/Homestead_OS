import type { LandFeature } from "./landModel";
type Point = [number, number];
const distance = (a:Point,b:Point) => Math.hypot((a[0]-b[0])*111320*Math.cos(a[1]*Math.PI/180),(a[1]-b[1])*111320);
export function atlasTreeProtected(tree:LandFeature,features:LandFeature[]):boolean {
 if(tree.geometry?.type!=="Point") return true;
 const p=tree.geometry.coordinates;
 return features.some(f=>{
  if(f.archivedAt||!f.active||!["zipline","treehouse"].includes(f.kind))return false;
  if(f.parentId===tree.id)return true;
  const g=f.geometry;
  const anchors=g?.type==="Point"?[g.coordinates]:g?.type==="LineString"?[g.coordinates[0],g.coordinates.at(-1)]:[];
  return anchors.some(a=>a&&distance(p,a)<=15);
 });
}
export function atlasClearableTrees(area:LandFeature,features:LandFeature[]):LandFeature[]{
 if(area.geometry?.type!=="Polygon")return [];
 const ring=area.geometry.coordinates[0]??[];
 function inside(p:Point){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
 return features.filter(f=>f.kind==="tree"&&f.active&&!f.archivedAt&&f.geometry?.type==="Point"&&inside(f.geometry.coordinates)&&!atlasTreeProtected(f,features));
}
