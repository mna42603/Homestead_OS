import { expect, it } from "vitest";
import JSZip from "jszip";
import { exportCheckpoint, generateExportZip } from "./exportProcessing";

it("produces a readable ZIP and reports bounded progress", async () => {
  const zip = new JSZip().file("records.json", JSON.stringify({ entries: [1, 2, 3] })).file("original.bin", new Uint8Array([0, 255, 4]));
  const progress: number[] = [];
  const blob = await generateExportZip(zip, { onProgress: value => progress.push(value.completed) });
  const restored = await JSZip.loadAsync(await blob.arrayBuffer());
  expect(await restored.file("records.json")!.async("string")).toBe('{"entries":[1,2,3]}');
  expect(await restored.file("original.bin")!.async("uint8array")).toEqual(new Uint8Array([0, 255, 4]));
  expect(progress.at(-1)).toBe(100);
  expect(progress.length).toBeLessThanOrEqual(101);
});

it("cancels during ZIP processing and permits a fresh export afterward", async () => {
  const controller = new AbortController();
  const zip = new JSZip().file("records.txt", "synthetic export row\n".repeat(100000));
  await expect(generateExportZip(zip, { signal: controller.signal, onProgress: () => controller.abort() })).rejects.toMatchObject({ name: "AbortError" });
  const blob = await generateExportZip(new JSZip().file("retry.txt", "complete"));
  expect(await (await JSZip.loadAsync(await blob.arrayBuffer())).file("retry.txt")!.async("string")).toBe("complete");
});

it("yields during preparation and checks cancellation before continuing", async () => {
  const controller = new AbortController();
  let anotherTaskRan = false;
  setTimeout(() => { anotherTaskRan = true; controller.abort(); }, 0);
  await expect(exportCheckpoint({ signal: controller.signal }, "Preparing records", 100, 1000)).rejects.toMatchObject({ name: "AbortError" });
  expect(anotherTaskRan).toBe(true);
});
