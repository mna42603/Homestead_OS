import { describe, expect, it } from "vitest";
import { splitGardenDocument, joinGardenDocument } from "./gardenDocumentParts";
const key = "hearthland.garden.records.v1";
describe("partitioned Garden documents", () => {
  it("keeps legacy documents readable and round-trips ordered history without mutating it", () => {
    const document = {schemaVersion:2,plans:[{id:"p2",stages:[{actualDate:null}]},{id:"p1",stages:[]}],placements:[{id:"place1"}],specimens:[],riskObservations:[],mitigationPlans:[]};
    const original = structuredClone(document);
    expect(splitGardenDocument(key,document)).toEqual([document]);
    const parts = splitGardenDocument(key,document,true);
    expect(parts).toHaveLength(4);
    expect(joinGardenDocument([parts[3],parts[0],parts[2],parts[1]])).toEqual(document);
    expect(document).toEqual(original);
  });
  it("changes one plan fragment without rewriting other plans or the document header", () => {
    const document = {schemaVersion:2,plans:Array.from({length:10000},(_,i)=>({id:`p${i}`,notes:"Synthetic".repeat(10),stages:[{actualDate:null}]})),placements:[]};
    const before = splitGardenDocument(key,document);
    const changed = structuredClone(document);
    changed.plans[5000].notes = "Field correction";
    const after = splitGardenDocument(key,changed,true);
    expect(after.filter((part,index)=>JSON.stringify(part)!==JSON.stringify(before[index]))).toHaveLength(1);
    expect(joinGardenDocument(after)).toEqual(changed);
    expect(Math.max(...after.map(part=>JSON.stringify(part).length))).toBeLessThan(1000);
  });
  it("refuses missing and duplicate entry identities instead of dropping history", () => {
    expect(()=>splitGardenDocument(key,{plans:[{id:"same"},{id:"same"}]},true)).toThrow("unique stable");
    expect(()=>splitGardenDocument(key,{plans:[{notes:"missing id"}]},true)).toThrow("unique stable");
    const parts=splitGardenDocument(key,{plans:[{id:"p1"}]},true);
    expect(()=>joinGardenDocument(parts.slice(1))).toThrow("header is missing");
    expect(()=>joinGardenDocument([...parts,parts[1]])).toThrow("incomplete");
  });
});
