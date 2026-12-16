import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { makeDocument } from "../lib/documents";
import { roughOpeningRows } from "../lib/contractor-documents";
import { normalizeProject, persistActivePhase, selectPhase } from "../lib/phases";
import { newProject } from "../lib/types";

test("rough-opening PDF requires verified dimensions and repeats the table over multiple pages", async () => {
  const project = newProject();
  project.data.openings = [{ id: "1", name: "101", width: "3/0", height: "7/0" }];
  await assert.rejects(makeDocument(project, "Rough-opening schedule"), /101/);
  project.data.openings.push({ id: "2", name: "2", reviewState: "ai-draft" });
  project.data.openings.push({ id: "3", name: "3", omitFromRoughOpening: true });
  assert.deepEqual(roughOpeningRows(project.data.openings).map((row) => row.name), ["101"]);
  project.data.openings[0] = { ...project.data.openings[0], roughOpeningWidth: "38.5", roughOpeningHeight: "85.25" };
  for (let i = 102; i < 165; i++) project.data.openings.push({
    id: String(i), name: String(i), roughOpeningWidth: 38.5, roughOpeningHeight: 85.25, roughOpeningNote: "Main building",
  });
  const pdf = await PDFDocument.load(await makeDocument(project, "Rough-opening schedule"));
  assert.equal(pdf.getTitle(), project.name + " - Rough-opening schedule");
  assert.ok(pdf.getPageCount() > 1);
});

test("the approved closeout copy stays at project level across phase changes", async () => {
  const project = newProject();
  await assert.rejects(makeDocument(project, "Warranty and O&M letter"), /authorized signer/);
  project.data.closeoutLetter = {
    recipient: "General Contractor", issueDate: "2026-12-16", warrantyStart: "",
    signedBy: "Authorized Signer", warranty: "Approved terms for this fixture.",
    operations: "Approved care instructions for this fixture.",
  };
  const data = persistActivePhase(project.data);
  const normalized = normalizeProject({ ...project, data });
  assert.deepEqual(selectPhase(normalized, data.activePhaseId!).data.closeoutLetter, project.data.closeoutLetter);
  const pdf = await PDFDocument.load(await makeDocument(normalized, "Warranty and O&M letter"));
  assert.equal(pdf.getTitle(), project.name + " - Warranty and O&M letter");
  assert.equal(pdf.getPageCount(), 1);
});
