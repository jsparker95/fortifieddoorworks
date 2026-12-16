import type { ProductionWorkSession } from "./types";

export function pieceRatePeriod(anchor: string, period: "week" | "month") {
  const start = new Date(anchor + "T00:00:00");
  const end = new Date(start);
  if (period === "week") {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setDate(end.getDate() + 7);
  } else {
    start.setDate(1);
    end.setTime(start.getTime());
    end.setMonth(end.getMonth() + 1);
  }
  return { start, end };
}

export function summarizePieceRate(rows: readonly ProductionWorkSession[], start: number, end: number, now: number) {
  const totals = new Map<string, { shift: number; approved: number; pending: number; credit: number; items: ProductionWorkSession[] }>();
  for (const row of rows) {
    const started = Date.parse(row.started_at);
    const ended = row.ended_at ? Date.parse(row.ended_at) : now;
    const hours = Math.max(0, Math.min(ended, end) - Math.max(started, start)) / 3_600_000;
    const completedHere = row.status === "completed" && !!row.ended_at && ended >= start && ended < end;
    const work = row.work_kind === "frame" || row.work_kind === "door" || row.work_kind === "hardware";
    if (!hours && !(completedHere && work)) continue;
    const email = row.worker_email.toLowerCase();
    const total = totals.get(email) ?? { shift: 0, approved: 0, pending: 0, credit: 0, items: [] };
    if (row.work_kind === "shift") total.shift += hours;
    if (row.work_kind === "coded" && row.status === "approved") total.approved += hours;
    if (row.work_kind === "coded" && row.status === "pending_approval") total.pending += hours;
    if (completedHere && work) {
      total.items.push(row);
      if (row.work_kind === "frame") total.credit += Number(row.piece_rate_hours);
    }
    totals.set(email, total);
  }
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([email, total]) => ({
    email,
    ...total,
    productive: Math.max(0, total.shift - total.approved),
    efficiency: total.shift > total.approved ? 100 * total.credit / (total.shift - total.approved) : null,
    items: total.items.sort((a, b) => Date.parse(b.ended_at!) - Date.parse(a.ended_at!)),
  }));
}
