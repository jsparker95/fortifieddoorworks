import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { assembleCloseoutPacket } from "../lib/closeout-packet";

test("O&M packet preserves source page order and sizes after its contents", async () => {
  const a = await PDFDocument.create(), b = await PDFDocument.create();
  a.addPage([320, 480]);
  b.addPage([400, 300]);
  b.addPage([500, 400]);
  const bytes = await assembleCloseoutPacket("Sample", [{ name: "Warranty", bytes: await a.save() }, { name: "Care sheets", bytes: await b.save() }]);
  const output = await PDFDocument.load(bytes);
  assert.deepEqual(output.getPages().map((page) => page.getSize()), [
    { width: 612, height: 792 }, { width: 320, height: 480 }, { width: 400, height: 300 }, { width: 500, height: 400 },
  ]);
  await assert.rejects(assembleCloseoutPacket("Sample", [{ name: "Corrupt file", bytes: new Uint8Array([1]) }]), /Corrupt file/);
});
