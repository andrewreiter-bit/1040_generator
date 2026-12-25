/** The answer key's IRS line for each box (src/packet/line-label.ts), on the real 2025 templates and field maps. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getFieldMap } from "../../src/fieldmaps";
import { loadTemplate } from "../../src/templates/store";
import { lineLabel } from "../../src/packet/line-label";

/** Every distinct line given to the boxes whose key matches. */
async function linesOf(formId: string, key: RegExp): Promise<Array<string | undefined>> {
  const map = getFieldMap(formId, 2025)!;
  const fields = (await loadTemplate(formId)).fields.filter((f) => key.test(map.fields[f.pdfFieldName]?.key ?? ""));
  assert.ok(fields.length, `${formId} has no box ${key}`);
  return [...new Set(fields.map((f) => lineLabel({ formId, key: map.fields[f.pdfFieldName].key, line: f.lineNumber, label: f.labelHint })))];
}

test("line labels: table rows carry the line they're on, not their row number", async () => {
  for (const [form, key, line] of [
    ["f8949", /^p\d\.r\d+\./, "1"], ["f8949", /^p\d\.total\./, "2"],
    ["f4797", /^line2\.\d\./, "2"], ["f4797", /^line10\.\d\./, "10"],
    ["f8995ac", /^line1\.\d\./, "1"], ["f8995", /^line1\.\d\./, "1"],
    ["f2441", /^provider\d\./, "1"], ["f2441", /^line2\.\d\./, "2"],
    ["f8825", /^line1\.\d\./, "1"], ["f8839", /^child\d\./, "1"],
    ["f1040sb", /^int\d+\./, "1"], ["f1040sb", /^div\d+\./, "5"],
  ] as const) assert.deepEqual(await linesOf(form, key), [line], `${form} ${key}`);
});

test("line labels: tables without printed line numbers get none", async () => {
  assert.deepEqual(await linesOf("f1040", /^dep1\.(ctc|odc|student|disabled)$/), [undefined]);
  assert.deepEqual(await linesOf("f1040sc", /^partV\.\d+\./), [undefined]);
  assert.deepEqual(await linesOf("f8582", /^partV\.\d\./), [undefined]);
});

test("line labels: a line mentioned in the instructions isn't the box's line", async () => {
  for (const [form, key, line] of [
    ["f8879", /^line1$/, "1"], ["f6251", /^line33$/, "33"], ["f6251", /^line35$/, "35"], ["f1125e", /^line4$/, "4"],
    ["f1040sse", /^partII\.f2_1$/, "14"], ["f1040sse", /^partII\.f2_3$/, "16"],
    ["f8825", /^line14\.A$/, "14"],   // the IRS description says "Row: 19"; the form prints 14
    ["f4797", /^line25a\.A$/, "25a"], ["f4797", /^line25b\.A$/, "25b"], ["f4797", /^line26a\.A$/, "26a"],
    ["f1040sd", /^line1b\.[degh]$/, "1b"], ["f1040se", /^line28\.[A-D]\./, "28"],
  ] as const) assert.deepEqual(await linesOf(form, key), [line], `${form} ${key}`);
});

test("line labels: the printed number wins where a key keeps an older form's", async () => {
  for (const [key, line] of [[/^line7$/, "7a"], [/^line11$/, "11a"], [/^line12$/, "12e"], [/^line13$/, "13a"], [/^line16$/, "16"], [/^line25a$/, "25a"]] as const)
    assert.deepEqual(await linesOf("f1040", key), [line]);
  assert.deepEqual(await linesOf("f1099r", /^CopyB\.box14[ab]$/), ["14"]);
  assert.deepEqual(await linesOf("f1065sk3", /^partII\.line1\.A\.a$/), ["1A"]);
});

test("line labels: Copy 2 of an information return isn't line 2", () => {
  assert.equal(lineLabel({ formId: "f1099int", line: "2", label: "Page 5. Copy 2. For calendar year." }), undefined);
  assert.equal(lineLabel({ formId: "f1099int", line: "1", label: "1. Interest income. $." }), "1");
});
