import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { accessDatabase, asUser, identities } from "./access-db";
import { readProductionLabel } from "../lib/production-qr";
import { summarizePieceRate } from "../lib/piece-rate-report";
import type { ProductionWorkSession } from "../lib/types";

const project = "00000000-0000-4000-8000-000000000010";
const phase = "00000000-0000-4000-8000-000000000011";
const opening = "00000000-0000-4000-8000-000000000012";
const args = [project, phase, opening, "frame", "America/Chicago"];
const install = "select public.record_field_installation($1,$2,$3,$4,$5) as result";

test("installation confirms once, keeps the original date and updates the correct phase", async () => {
  const db = await accessDatabase();
  try {
    await db.exec(await readFile("supabase/migrations/20261216063000_field_scanning.sql", "utf8"));
    await db.query("insert into public.projects(id,name,data) values($1,'Field project',$2)", [project, {
      installing: true, activePhaseId: phase,
      phases: [{ id: phase, data: { openings: [{ id: opening, name: "101", pieceRateHours: 1.5 }], milestones: {} } }],
    }]);
    await asUser(db, identities.outsider);
    await assert.rejects(db.query(install, args), /Workspace membership is required/);
    await asUser(db, identities.operator);
    await assert.rejects(db.query("insert into public.installation_scans(project_id,phase_id,opening_id,work_kind) values($1,$2,$3,$4)", args.slice(0, 4)), /permission denied/);
    const first = (await db.query<{ result: { date: string; alreadyRecorded: boolean } }>(install, args)).rows[0].result;
    assert.equal(first.alreadyRecorded, false);
    assert.deepEqual((await db.query(install, args)).rows[0], { result: { date: first.date, alreadyRecorded: true } });
    assert.equal((await db.query("select worker_email from public.installation_scans")).rows.length, 1);
    assert.deepEqual((await db.query("select data #>> array['milestones',$1,'Frames installed'] as date from public.projects", [opening])).rows[0], { date: first.date });

    await db.query("insert into public.production_work_sessions (worker_email,work_kind) values($1,'shift')", [identities.operator.email]);
    const { rows } = await db.query<{ id: string; piece_rate_hours: string }>(
      "insert into public.production_work_sessions (worker_email,work_kind,project_id,phase_id,opening_id) values($1,'frame',$2,$3,$4) returning id,piece_rate_hours",
      [identities.operator.email, project, phase, opening],
    );
    assert.equal(Number(rows[0].piece_rate_hours), 1.5);
    const finish = "select public.finish_field_timer($1,'America/Chicago') as result";
    const finished = await db.query<{ result: { milestoneSaved: boolean } }>(finish, [rows[0].id]);
    assert.equal(finished.rows[0].result.milestoneSaved, true);
    const saved = await db.query<{ status: string }>("select status from public.production_work_sessions where id=$1", [rows[0].id]);
    assert.equal(saved.rows[0].status, "completed");
    const mirror = await db.query<{ date: string }>("select data #>> array['milestones',$1,'Frames produced'] as date from public.projects", [opening]);
    assert.ok(mirror.rows[0].date);
    await asUser(db, identities.manager);
    assert.equal((await db.query("select worker_email from public.installation_scans")).rows.length, 1);
  } finally { await db.close(); }
});

test("scan links accept legacy labels and reject unrelated URLs", () => {
  const origin = "https://fortifieddoorworks.app";
  assert.deepEqual(readProductionLabel("/?project=p&phase=q&item=o&kind=Frames", origin), {
    projectId: "p", phaseId: "q", openingId: "o", kind: "frame",
  });
  assert.equal(readProductionLabel("https://unrelated.test/production?project=p&phase=q&item=o&kind=Doors", origin), null);
  assert.equal(readProductionLabel("/production?project=p&phase=q&kind=Frames", origin), null);
});

test("period reports prorate shifts across midnight and credit completions in the completion period", () => {
  const start = Date.parse("2026-12-14T00:00:00Z");
  const end = Date.parse("2026-12-21T00:00:00Z");
  const rows = [
    { work_kind: "shift", status: "completed", started_at: "2026-12-13T22:00:00Z", ended_at: "2026-12-14T06:00:00Z" },
    { work_kind: "coded", status: "approved", started_at: "2026-12-14T04:00:00Z", ended_at: "2026-12-14T05:00:00Z" },
    { work_kind: "coded", status: "pending_approval", started_at: "2026-12-14T05:00:00Z", ended_at: "2026-12-14T06:00:00Z" },
    { work_kind: "frame", status: "completed", started_at: "2026-12-13T23:00:00Z", ended_at: "2026-12-14T02:00:00Z", piece_rate_hours: 4 },
  ].map((row) => ({ ...row, worker_email: identities.operator.email } as ProductionWorkSession));
  const [total] = summarizePieceRate(rows, start, end, end);
  assert.deepEqual([total.shift, total.approved, total.pending, total.productive, total.credit, total.efficiency], [6, 1, 1, 5, 4, 80]);
});
