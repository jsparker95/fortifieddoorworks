import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { extractionPromptContext, extractionPromptDefaults, extractionPromptSnapshot, type ExtractionPrompt } from "../lib/extraction-prompts";
import { accessDatabase, asUser, identities } from "./access-db";

test("prompt settings seed every stage and a run retains its original version after edits", async () => {
  const db = await accessDatabase();
  try {
    await db.exec("create role service_role");
    for (const file of ["supabase/migrations/20261023144042_document_extraction_jobs.sql", "supabase/migrations/20261228090200_extraction_prompts.sql"]) {
      await db.exec(await readFile(file, "utf8"));
    }
    await asUser(db, identities.operator);
    const original = extractionPromptSnapshot((await db.query<ExtractionPrompt>("select * from extraction_prompts")).rows);
    assert.equal(original.walls?.instructions, extractionPromptDefaults.walls);
    assert.equal(Object.keys(original).length, 5);
    assert.equal((await db.query("update extraction_prompts set instructions='Operator edit' where task='walls' returning task")).rows.length, 0);
    await asUser(db, identities.manager);
    const update = await db.query<ExtractionPrompt>("update extraction_prompts set instructions='Use partition labels' where task='walls' returning *");
    assert.equal(update.rows[0].version, 2);
    assert.match(extractionPromptContext("walls", original), /assembly details/);
    assert.match(extractionPromptContext("doors", original), /Frames:.*\nDoors:/);
    assert.match(extractionPromptContext("walls", extractionPromptSnapshot(update.rows)), /Use partition labels/);
  } finally { await db.close(); }
});
