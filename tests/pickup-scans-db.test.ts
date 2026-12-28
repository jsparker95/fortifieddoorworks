import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { accessDatabase, asUser, identities } from "./access-db";
import { newProject } from "../lib/types";

test("Will Call scan is idempotent and frame-only openings reject door scans", async () => {
  const db = await accessDatabase();
  try {
    for (const file of ["supabase/migrations/20261216063000_field_scanning.sql", "supabase/migrations/20261228090300_will_call_scanning.sql"]) {
      await db.exec(await readFile(file, "utf8"));
    }
    const project = newProject(), phase = project.data.phases![0], opening = crypto.randomUUID();
    project.data.fulfillmentMode = "Will Call";
    phase.data.openings = [{ id: opening, name: "307", doorType: "NA", wall: "2" }];
    await db.query("insert into projects(id,name,data) values($1,'Will Call job',$2)", [project.id, JSON.stringify(project.data)]);
    await asUser(db, identities.operator);
    const scan = (kind: string) => db.query<{ result: { alreadyRecorded: boolean } }>(
      "select record_field_pickup($1,$2,$3,$4,'America/Denver') result", [project.id,phase.id,opening,kind]);
    await assert.rejects(scan("door"), /no applicable item/);
    assert.equal((await scan("frame")).rows[0].result.alreadyRecorded, false);
    assert.equal((await scan("frame")).rows[0].result.alreadyRecorded, true);
    assert.equal((await db.query("select id from pickup_scans")).rows.length, 1);
  } finally { await db.close(); }
});
