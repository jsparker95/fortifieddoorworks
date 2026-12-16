"use client";

import { useEffect, useState } from "react";
import { pieceRatePeriod, summarizePieceRate } from "@/lib/piece-rate-report";
import { supabase } from "@/lib/supabase";
import type { ProductionWorkSession } from "@/lib/types";

const localDate = () => new Date().toLocaleDateString("en-CA");

export function PieceRateReport({ email, manager, refreshKey }: { email: string; manager: boolean; refreshKey: number }) {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState(localDate);
  const [team, setTeam] = useState(false);
  const [result, setResult] = useState<{ key: string; rows: ProductionWorkSession[]; names: Record<string, string>; error?: string }>();
  const key = [email, period, anchor, team && manager, refreshKey].join("|");
  const { start, end } = pieceRatePeriod(anchor, period);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { start, end } = pieceRatePeriod(anchor, period);
      const rows: ProductionWorkSession[] = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        let query = supabase.from("production_work_sessions").select("*")
          .lt("started_at", end.toISOString())
          .or("ended_at.is.null,ended_at.gte." + start.toISOString())
          .order("started_at").order("id").range(offset, offset + pageSize - 1);
        if (!team || !manager) query = query.eq("worker_email", email.toLowerCase());
        const { data, error } = await query;
        if (cancelled) return;
        if (error) {
          setResult({ key, rows: [], names: {}, error: error.message });
          return;
        }
        rows.push(...data);
        if (data.length < pageSize) break;
      }
      const names: Record<string, string> = {};
      if (team && manager && rows.length) {
        const { data } = await supabase.rpc("list_production_employee_names", {
          p_emails: [...new Set(rows.map((row) => row.worker_email))],
        });
        for (const row of data || []) names[row.worker_email] = row.display_name;
      }
      if (!cancelled) setResult({ key, rows, names });
    })().catch(() => { if (!cancelled) setResult({ key, rows: [], names: {}, error: "Could not load the report." }); });
    return () => { cancelled = true; };
  }, [anchor, email, key, manager, period, team]);

  const current = result?.key === key ? result : undefined;
  const totals = current ? summarizePieceRate(current.rows, +start, +end, Date.now()) : [];
  const hours = (n: number) => n.toFixed(2);
  return <section className="production-card">
    <h2>Piece-rate report</h2>
    <div className="field-report-filters">
      <label>Period<select value={period} onChange={(event) => setPeriod(event.target.value === "month" ? "month" : "week")}><option value="week">Week</option><option value="month">Month</option></select></label>
      <label>Date<input type="date" required value={anchor} onChange={(event) => { if (event.target.value) setAnchor(event.target.value); }}/></label>
      {manager && <label>Employee view<select value={team ? "team" : "own"} onChange={(event) => setTeam(event.target.value === "team")}><option value="own">My hours</option><option value="team">Team hours</option></select></label>}
    </div>
    <p>{start.toLocaleDateString()} – {new Date(+end - 1).toLocaleDateString()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
    <p>Efficiency = frame credit ÷ (shift hours − approved coded hours).</p>
    {!current && <p role="status">Loading report…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {current && !current.error && !totals.length && <p>No work recorded for this period.</p>}
    {totals.map((total) => <article className="field-report-employee" key={total.email}>
      {team && manager && <h3>{current?.names[total.email] || total.email}</h3>}
      <dl>
        <div><dt>Shift hours</dt><dd>{hours(total.shift)}</dd></div>
        <div><dt>Approved coded</dt><dd>{hours(total.approved)}</dd></div>
        <div><dt>Pending coded</dt><dd>{hours(total.pending)}</dd></div>
        <div><dt>Productive hours</dt><dd>{hours(total.productive)}</dd></div>
        <div><dt>Piece-rate credit</dt><dd>{hours(total.credit)} hr</dd></div>
        <div><dt>Efficiency</dt><dd>{total.efficiency === null ? "N/A" : Math.round(total.efficiency) + "%"}</dd></div>
      </dl>
      {!!total.items.length && <details><summary>Completed items ({total.items.length})</summary>
        <ul>{total.items.map((row) => <li key={row.id}>{new Date(row.ended_at!).toLocaleDateString()} · {row.work_kind} · {row.opening_mark}{row.piece_rate_hours > 0 && " · " + hours(row.piece_rate_hours) + " hr credit"}</li>)}</ul>
      </details>}
    </article>)}
  </section>;
}
