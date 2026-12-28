"use client";

import { useMemo, useState } from "react";
import { activePhase } from "@/lib/phases";
import { derive } from "@/lib/production";
import type { ProjectStatus } from "@/lib/project-statuses";
import type { Project } from "@/lib/types";

const dateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export function DashboardActivity({ projects, statuses }: { projects: Project[]; statuses: ProjectStatus[] }) {
  const [period, setPeriod] = useState("All time");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [builtDates, installedDates] = useMemo(() => {
    const built: string[] = [], installed: string[] = [];
    for (const project of projects) {
      const seen = new Set<string>();
      for (const phase of project.data.phases ?? [activePhase(project.data)]) {
        for (const frame of derive(phase.data).frames) {
          if (String(frame.wall).trim().toLowerCase() === "na" || seen.has(frame.id)) continue;
          seen.add(frame.id);
          const dates = phase.data.milestones[frame.id];
          if (dates?.["Frames produced"]) built.push(dates["Frames produced"].slice(0, 10));
          if (dates?.["Frames installed"]) installed.push(dates["Frames installed"].slice(0, 10));
        }
      }
    }
    return [built, installed];
  }, [projects]);
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (period === "Week") start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  if (period === "Month") start.setDate(1);
  const lower = period === "Custom range" ? from : period === "All time" ? "" : dateKey(start);
  const upper = period === "Custom range" ? until : period === "All time" ? "" : dateKey(today);
  const invalid = Boolean(lower && upper && lower > upper);
  const count = (dates: string[]) => dates.filter((date) => (!lower || date >= lower) && (!upper || date <= upper)).length;
  const projectCounts = new Map<string, number>();
  for (const project of projects) {
    projectCounts.set(project.status, (projectCounts.get(project.status) || 0) + 1);
    if (project.substatus_id) projectCounts.set(project.substatus_id, (projectCounts.get(project.substatus_id) || 0) + 1);
  }
  return <>
    <section className="panel dashboard-detail-panel">
      <div className="panel-heading"><h2>Frame activity</h2>
        <label>Period <select value={period} onChange={(event) => setPeriod(event.target.value)}>
          {["All time", "Month", "Week", "Day", "Custom range"].map((option) => <option key={option}>{option}</option>)}
        </select></label></div>
      {period === "Custom range" && <div className="actions">
        <label>From <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label>Through <input type="date" value={until} onChange={(event) => setUntil(event.target.value)} /></label>
      </div>}
      {invalid ? <p role="alert">Choose an end date on or after the start date.</p> :
        <dl className="actions"><div><dt>Frames built</dt><dd>{count(builtDates)}</dd></div>
          <div><dt>Frames installed</dt><dd>{count(installedDates)}</dd></div></dl>}
    </section>
    <section className="panel dashboard-detail-panel">
      <div className="panel-heading"><h2>Projects by current status</h2></div>
      <ul>{statuses.filter((status) => !status.parent_id && (status.enabled || projectCounts.has(status.id))).map((status) => {
        const children = statuses.filter((entry) => entry.parent_id === status.id && (entry.enabled || projectCounts.has(entry.id)));
        return <li key={status.id}>{children.length ? <details><summary>{status.name} · {projectCounts.get(status.id) || 0}</summary>
          <ul>{children.map((child) => <li key={child.id}>{child.name} · {projectCounts.get(child.id) || 0}</li>)}</ul>
        </details> : <>{status.name} · {projectCounts.get(status.id) || 0}</>}</li>;
      })}</ul>
    </section>
  </>;
}
