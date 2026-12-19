// @vitest-environment jsdom
import { expect, it } from "vitest";
import { migrateTask } from "./taskDomain";
import { fieldInstructions } from "./fieldInstructions";
it("keeps legacy Garden source IDs out of the field summary while retaining user instructions", () => {
 const task=migrateTask({id:"garden-task",title:"Transplant lettuce",done:false,source:"garden",dueDate:"2026-09-18",description:"Transplant for Garden plan private-plan-id in growing area area-id, placement planting-id (North row). Selected date: 2026-09-18. Recommendation rules synthetic; catalog synthetic."});
 expect(fieldInstructions(task)).toBe("Transplant lettuce in North row. Planned for 2026-09-18.");
 expect(fieldInstructions({...task,workInstructions:"Wear gloves and water after planting",userOverriddenFields:["workInstructions"]})).toBe("Wear gloves and water after planting");
});
