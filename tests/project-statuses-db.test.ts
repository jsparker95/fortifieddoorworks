import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { accessDatabase, asUser, identities } from "./access-db";
import { defaultProjectStatuses } from "../lib/project-statuses";

test("status settings preserve existing projects and enforce two levels and enabled assignments", async () => {
  const db = await accessDatabase();
  try {
    await db.exec("insert into projects(name,status) values ('Existing','Submittal')");
    await db.exec(await readFile("supabase/migrations/20261228090000_project_statuses.sql", "utf8"));
    await asUser(db, identities.operator);
    assert.deepEqual(
      (await db.query("select id,name,parent_id,enabled from project_statuses order by id collate \"C\"")).rows,
      [...defaultProjectStatuses].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    assert.equal((await db.query<{ status: string }>("select status from projects where name='Existing'")).rows[0].status, "Submittal");
    await assert.rejects(db.exec("insert into project_statuses(name) values ('Denied')"), /row-level security/);
    await db.exec("insert into projects(name,status,substatus_id) values ('Bid','Estimating','estimate-sent'), ('Phone order','Awarded',null)");
    await assert.rejects(db.exec("insert into projects(name,status,substatus_id) values ('Wrong parent','Awarded','estimate-sent')"), /enabled substatus/);
    await asUser(db, identities.manager);
    await db.exec("update project_statuses set name='Bid sent',enabled=false where id='estimate-sent'");
    await assert.rejects(db.exec("insert into project_statuses(name,parent_id) values ('Third level','estimate-in-progress')"), /top-level status/);
    await asUser(db, identities.operator);
    await assert.rejects(db.exec("insert into projects(name,status,substatus_id) values ('New bid','Estimating','estimate-sent')"), /enabled substatus/);
    await db.exec("update projects set scope='Reviewed' where name='Bid'");
    assert.equal((await db.query<{ substatus_id: string }>("select substatus_id from projects where name='Bid'")).rows[0].substatus_id, "estimate-sent");
    await db.exec("update projects set status='Awarded',substatus_id=null where name='Bid'");
    await asUser(db, identities.outsider);
    assert.equal((await db.query("select * from project_statuses")).rows.length, 0);
  } finally {
    await db.close();
  }
});
