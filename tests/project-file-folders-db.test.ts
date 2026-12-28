import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { accessDatabase, asUser, identities } from "./access-db";
import { newProject } from "../lib/types";

test("shared plan filing preserves the source and restricts removal to a global admin", async () => {
  const db = await accessDatabase();
  const project = newProject();
  const id = crypto.randomUUID();
  try {
    await db.exec("create role service_role");
    for (const file of [
      "database/migrations/20261007160337_project_level_documents.sql",
      "supabase/migrations/20261012212405_hardware_component_documents_brands.sql",
      "supabase/migrations/20261014152239_door_frame_cutsheets.sql",
      "supabase/migrations/20261023144042_document_extraction_jobs.sql",
      "supabase/migrations/20261228090100_project_file_folders.sql",
    ]) await db.exec(await readFile(file, "utf8"));
    await db.query("insert into projects (id,name,data) values ($1,'Test job',$2)", [project.id, JSON.stringify(project.data)]);
    await asUser(db, identities.operator);
    await db.query("insert into project_documents (id,project_id,file_name,storage_path,folder) values ($1,$2,'Plans.pdf',$3,'Plans and Specs')",
      [id, project.id, `${project.id}/project/${id}/plans.pdf`]);
    await assert.rejects(db.query("update project_documents set archived_at=now() where id=$1", [id]), /Global Admin/i);
    await assert.rejects(db.query("select archive_project_file($1,$2)", [project.id,id]), /Global Admin/i);
    await asUser(db, identities.brian);
    await db.query("select archive_project_file($1,$2)", [project.id,id]);
    const result = await db.query<{ folder: string; archived_at: Date }>("select folder,archived_at from project_documents where id=$1", [id]);
    assert.equal(result.rows[0].folder, "Plans and Specs");
    assert.ok(result.rows[0].archived_at);
  } finally { await db.close(); }
});
