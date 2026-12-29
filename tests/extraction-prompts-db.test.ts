import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { test } from "node:test";
import { extractionPromptContext, extractionPromptDefaults, type ExtractionPrompt } from "../lib/extraction-prompts";
import { accessDatabase, asUser, identities } from "./access-db";

test("wall and door type naming guidance applies to defaults and to edited prompts", () => {
  const wallRule = "Use the printed wall type label or number. Omit project and building names and drawing detail bubbles.";
  assert.ok(extractionPromptContext("walls", []).includes(wallRule));
  assert.equal(extractionPromptContext("walls", [{ task: "walls", instructions: wallRule }]), `Walls: ${wallRule}`);
  assert.match(extractionPromptContext("types", [{ task: "doorTypes", instructions: "Review glazing." }]),
    /Review glazing\.\nUse the printed door type code .*Omit project and building names\./);
});

test("extraction guidance reflects the latest saved settings for each stage", async () => {
  const db = await accessDatabase();
  try {
    await db.exec("create role service_role");
    for (const file of ["supabase/migrations/20261023144042_document_extraction_jobs.sql", "supabase/migrations/20261228090200_extraction_prompts.sql"]) {
      await db.exec(await readFile(file, "utf8"));
    }
    await asUser(db, identities.operator);
    const readPrompts = async () => (await db.query<ExtractionPrompt>("select * from extraction_prompts")).rows;
    const defaults = await readPrompts();
    assert.equal(defaults.length, 5);
    assert.equal(defaults.find((row) => row.task === "walls")?.instructions, extractionPromptDefaults.walls);
    assert.match(extractionPromptContext("walls", defaults), /assembly details/);
    assert.match(extractionPromptContext("doors", defaults), /Frames:.*\nDoors:/);
    assert.equal((await db.query("update extraction_prompts set instructions='Operator edit' where task='walls' returning task")).rows.length, 0);
    await asUser(db, identities.manager);
    const update = await db.query<ExtractionPrompt>("update extraction_prompts set instructions='Use partition labels' where task='walls' returning *");
    assert.equal(update.rows[0].version, 2);
    const current = await readPrompts();
    assert.match(extractionPromptContext("walls", current), /Use partition labels/);
    assert.doesNotMatch(extractionPromptContext("walls", current), /assembly details/);
    assert.match(extractionPromptContext("hardware", current), /reusable groups/);
  } finally { await db.close(); }
});

test("the extraction worker reads current instructions before each model call", async () => {
  const workerPath = "lib/drawing-takeoff/job-extract.ts";
  const code = ts.transpileModule(await readFile(workerPath, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const workerExports = {} as { extractTask: (taskId: string) => Promise<unknown> };
  const require = createRequire(resolve(workerPath));
  const systems: string[] = [];
  const writes: Record<string, unknown>[] = [];
  let instructions = "First saved instructions";
  const db = {
    from(table: string) {
      if (table === "extraction_prompts") {
        return { select: async () => ({ data: [{ task: "walls", instructions }], error: null }) };
      }
      assert.equal(table, "document_extraction_tasks");
      return {
        select: () => ({ eq: (_column: string, id: string) => ({ single: async () => ({
          data: { id, job_id: "job", status: "pending", attempts: 0, kind: "walls", input: { pages: [1] } },
          error: null,
        }) }) }),
        update: (values: Record<string, unknown>) => ({ eq: async () => {
          writes.push(values);
          return { error: null };
        } }),
      };
    },
  };
  const modules: Record<string, unknown> = {
    "./job-store": {
      workerClient: () => db,
      loadJob: async () => ({ job: { status: "extracting", prompt_snapshot: { walls: { instructions: "Old stored instructions" } } } }),
    },
    "./source-model": {
      readSourceModel: async (_kind: string, _schema: unknown, system: string) => {
        systems.push(system);
        return { output: { walls: [] }, finishReason: "stop", response: {} };
      },
    },
    "./pdf-server": {},
  };
  runInNewContext(code, {
    exports: workerExports,
    require: (name: string) => modules[name] ?? require(name),
    console: { info: () => {} },
  });
  await workerExports.extractTask("first");
  instructions = "Latest saved instructions";
  await workerExports.extractTask("second");

  assert.equal(systems.length, 2);
  assert.match(systems[0], /First saved instructions/);
  assert.match(systems[1], /Latest saved instructions/);
  assert.doesNotMatch(systems.join("\n"), /Old stored instructions/);
  assert.ok(writes.every((values) => !("prompt_snapshot" in values)));
});
