"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, DoorOpen, LogOut, Play, Square } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { normalizeProject, resolvePhaseForOpening } from "@/lib/phases";
import { readProductionLabel, type ProductionWorkKind } from "@/lib/production-qr";
import { fulfillmentApplies, fulfillmentStage } from "@/lib/fulfillment-progress";
import { projectFulfillment } from "@/lib/project-fulfillment";
import { eligible, str } from "@/lib/production";
import { canManageProduction, isWorkspaceRole } from "@/lib/access";
import { PieceRateReport } from "./piece-rate-report";
import { formatProductionDuration } from "@/lib/production-timer";
import type { ProductionWorkSession, Project, ProjectPhase, Row } from "@/lib/types";

const codedCategories = ["Cleaning / staging", "Delivery", "Inventory", "Project support", "Training", "Other approved work"];
const elapsed = (row: ProductionWorkSession, now: number) => Math.max(0, new Date(row.ended_at || now).getTime() - new Date(row.started_at).getTime());
const errorMessage = (error: unknown, fallback: string) =>
  typeof error === "object" && error && "message" in error && typeof error.message === "string" ? error.message : fallback;
const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const asProject = (row: Record<string, unknown>) => normalizeProject(row as unknown as Project);
type ScannedOpening = { projectId: string; phaseId: string; openingId: string; kind: "frame" | "door" | "hardware" };

export function ProductionApp() {
  const openedLabel = useRef("");
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [sessions, setSessions] = useState<ProductionWorkSession[]>([]);
  const [activeProject, setActiveProject] = useState("");
  const [activePhase, setActivePhase] = useState("");
  const [openingId, setOpeningId] = useState("");
  const [workKind, setWorkKind] = useState<ProductionWorkKind>("frame");
  const [scannedOpening, setScannedOpening] = useState<ScannedOpening | null>(null);
  const [scanError, setScanError] = useState("");
  const [codedCategory, setCodedCategory] = useState(codedCategories[0]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [view, setView] = useState<"production" | "installation" | "pickup" | "report">("production");
  const [scanInput, setScanInput] = useState("");
  const [manager, setManager] = useState(false);
  const [reportRevision, setReportRevision] = useState(0);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async (userEmail: string) => {
    setError("");
    const member = await supabase.from("workspace_members").select("email,role,active").eq("email", userEmail.toLowerCase()).maybeSingle();
    if (member.error) throw member.error;
    if (!member.data?.active) throw new Error("This account does not have access to the workspace. Ask a manager to add you.");
    const [projectResult, sessionResult] = await Promise.all([
      supabase.from("projects").select("*").order("name"),
      supabase.from("production_work_sessions").select("*").eq("worker_email", userEmail.toLowerCase()).order("started_at", { ascending: false }).limit(40),
    ]);
    if (projectResult.error) throw projectResult.error;
    if (sessionResult.error) throw sessionResult.error;
    setProjects((projectResult.data || []).map((row) => asProject(row as Record<string, unknown>)));
    setSessions((sessionResult.data || []) as ProductionWorkSession[]);
    setManager(isWorkspaceRole(member.data.role) && canManageProduction(member.data.role));
    setEmail(userEmail);
    setAuthenticated(true);
  }, []);

  const refresh = useCallback(async () => {
    const user = await supabase.auth.getUser();
    if (user.error) throw user.error;
    if (!user.data.user?.email) return;
    const result = await supabase.from("production_work_sessions").select("*").eq("worker_email", user.data.user.email.toLowerCase()).order("started_at", { ascending: false }).limit(40);
    if (result.error) throw result.error;
    setSessions((result.data || []) as ProductionWorkSession[]);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const result = await supabase.auth.getUser();
        if (!alive) return;
        if (result.data.user?.email) await load(result.data.user.email);
      } catch (cause) { if (alive) setError(cause instanceof Error ? cause.message : "Could not load production."); }
      finally { if (alive) setChecking(false); }
    })();
    const tick = window.setInterval(() => setNow(Date.now()), 1_000);
    const poll = window.setInterval(() => { void refresh().catch(() => undefined); }, 30_000);
    return () => { alive = false; window.clearInterval(tick); window.clearInterval(poll); };
  }, [load, refresh]);

  const selectLabel = useCallback((value: string, availableProjects: Project[]) => {
    const label = readProductionLabel(value, window.location.origin);
    setScannedOpening(null);
    setOpeningId("");
    if (!label) {
      setScanError("Scan a Fortified Doorworks frame, door or hardware label.");
      return;
    }
    const project = availableProjects.find((row) => row.id === label.projectId && row.status !== "Archived");
    const phaseId = project && resolvePhaseForOpening(project.data, label.phaseId, label.openingId);
    const phase = project?.data.phases?.find((row) => row.id === phaseId);
    const opening = phase?.data.openings.find((row) => row.id === label.openingId && eligible(row));
    if (!project || !phase || !opening) {
      setScanError("This opening is unavailable. Check that the label is from an active job and the opening is approved.");
      return;
    }

    setActiveProject(project.id);
    setActivePhase(phase.id);
    setOpeningId(opening.id);
    setWorkKind(label.kind);
    setScannedOpening({ ...label, phaseId: phase.id });
    if (projectFulfillment(project.data) === "Will Call") setView("pickup");
    setScanError("");
    setError("");
  }, []);

  useEffect(() => {
    if (!authenticated || !window.location.search || openedLabel.current === window.location.href) return;
    openedLabel.current = window.location.href;
    selectLabel(window.location.href, projects);
  }, [authenticated, projects, selectLabel]);

  async function submitLabel(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    const label = readProductionLabel(scanInput.trim(), window.location.origin);
    if (!label) {
      selectLabel(scanInput.trim(), projects);
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.from("projects").select("*").eq("id", label.projectId).maybeSingle();
      if (error) throw error;
      const availableProjects = data ? [asProject(data)] : [];
      selectLabel(scanInput.trim(), availableProjects);
      if (data) setProjects((current) => current.some((row) => row.id === data.id)
        ? current.map((row) => row.id === data.id ? availableProjects[0] : row)
        : [...current, availableProjects[0]]);
      setScanInput("");
      if (window.location.search) window.history.replaceState(null, "", "/production");
    } catch (cause) { setScanError(errorMessage(cause, "Could not load the scanned job.")); }
    finally { setBusy(false); }
  }

  const ownSessions = useMemo(() => sessions.filter((row) => row.worker_email.toLowerCase() === email.toLowerCase()), [sessions, email]);
  const shift = ownSessions.find((row) => row.work_kind === "shift" && row.status === "running");
  const task = ownSessions.find((row) => row.work_kind !== "shift" && row.status === "running");
  const fieldMode = view === "installation" ? "Install" : view === "pickup" ? "Will Call" : undefined;
  const permitsProject = (row: Project) => !fieldMode || projectFulfillment(row.data) === fieldMode ||
    (fieldMode === "Install" && !row.data.fulfillmentMode && row.data.installing);
  const project = projects.find((row) => row.id === activeProject && permitsProject(row));
  const stage = fieldMode ? fulfillmentStage[fieldMode][workKind] : "";
  const phases = project?.data.phases || [];
  const phase = phases.find((row) => row.id === activePhase) || phases[0];
  const openings: Row[] = (phase?.data.openings || []).filter(eligible);
  const opening = openings.find((row) => row.id === openingId);
  const scanMatchesCurrent = !!scannedOpening && scannedOpening.projectId === project?.id && scannedOpening.phaseId === phase?.id && scannedOpening.openingId === opening?.id && scannedOpening.kind === workKind;

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await supabase.auth.signInWithPassword({ email: loginEmail.trim(), password });
      if (result.error) throw result.error;
      if (!result.data.user?.email) throw new Error("Could not read the signed-in account.");
      await load(result.data.user.email);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not sign in."); }
    finally { setBusy(false); }
  }

  async function startShift() {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await supabase.from("production_work_sessions").insert({ worker_email: email.toLowerCase(), work_kind: "shift", coded_category: "", status: "running", started_at: new Date().toISOString(), piece_rate_hours: 0 });
      if (result.error) throw result.error;
      setMessage("Shift started. Choose a job and start your first task when you’re ready.");
      await refresh();
    } catch (cause) { setError(errorMessage(cause, "Could not start your shift.")); }
    finally { setBusy(false); }
  }

  async function startTask(kind: "frame" | "door" | "hardware" | "coded") {
    if (kind !== "coded" && (!project || !phase || !opening)) { setError("Choose a job, phase, and opening first."); return; }
    setBusy(true); setError(""); setMessage("");
    const values = kind === "coded" ? {
      worker_email: email.toLowerCase(), work_kind: kind, coded_category: codedCategory, status: "running", started_at: new Date().toISOString(), piece_rate_hours: 0,
    } : {
      worker_email: email.toLowerCase(), work_kind: kind, coded_category: "", project_id: project!.id, phase_id: phase!.id, opening_id: opening!.id, opening_mark: str(opening!.name), status: "running", started_at: new Date().toISOString(), piece_rate_hours: 0,
    };
    try {
      const result = await supabase.from("production_work_sessions").insert(values as never);
      if (result.error) throw result.error;
      setMessage(kind === "coded" ? `${codedCategory} timer started.` : `${kind[0].toUpperCase()}${kind.slice(1)} work started for ${str(opening!.name)}.`);
      await refresh();
    } catch (cause) { setError(errorMessage(cause, "Could not start this timer.")); }
    finally { setBusy(false); }
  }

  async function confirmFulfillment() {
    if (!project || !phase || !opening || !fieldMode || !fulfillmentApplies(opening, workKind)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.rpc(view === "pickup" ? "record_field_pickup" : "record_field_installation", {
        p_project_id: project.id, p_phase_id: phase.id, p_opening_id: opening.id,
        p_kind: workKind, p_timezone: timezone(),
      });
      if (error) throw error;
      setProjects((current) => current.map((job) => job.id !== project.id ? job : {
        ...job, data: { ...job.data, phases: job.data.phases?.map((item) => item.id !== phase.id ? item : ({
          ...item, data: { ...item.data, milestones: { ...item.data.milestones,
            [opening.id]: { ...item.data.milestones[opening.id], [stage]: data.date },
          } },
        })) },
      }));
      setMessage(data.alreadyRecorded ? `${opening.name} was already recorded on ${data.date}.` : `${opening.name}: ${stage.toLowerCase()}.`);
    } catch (cause) { setError(errorMessage(cause, "Could not record the milestone. Scan again and retry.")); }
    finally { setBusy(false); }
  }

  async function stop(row: ProductionWorkSession) {
    if (row.work_kind === "shift" && task) { setError("Finish the active task before ending your shift."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.rpc("finish_field_timer", { p_session_id: row.id, p_timezone: timezone() });
      if (error) throw error;
      if (data.alreadyFinished) setMessage("This timer was already saved.");
      else if (row.work_kind === "coded") setMessage("Coded time sent to a manager for review.");
      else {
        const duration = formatProductionDuration(elapsed({ ...row, ended_at: data.endedAt }, now));
        if (row.work_kind === "shift") setMessage(`Shift recorded · ${duration}.`);
        else setMessage(data.milestoneSaved
          ? `Timer recorded · ${duration}. Project milestone saved.`
          : `Timer recorded · ${duration}. The opening is unavailable, so the milestone could not be recorded.`);
      }
      setReportRevision((value) => value + 1);
      await refresh();
    } catch (cause) { setError(errorMessage(cause, "Could not save this timer.")); }
    finally { setBusy(false); }
  }

  if (checking) return <main className="production-app"><div className="production-app-loading">Loading production…</div></main>;
  if (!authenticated) return <main className="production-app"><section className="production-login"><img src="/production-hardware-logo.png" alt="Fortified Doorworks"/><h1>Production</h1><p>Sign in to clock your shift and record shop-floor work.</p><form onSubmit={signIn}><label>Email<input type="email" autoComplete="username" required value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)}/></label><button className="production-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button></form>{error && <p role="alert" className="production-error">{error}</p>}<Link href="/">Workspace sign in</Link></section></main>;

  return <main className="production-app"><header className="production-app-header"><div><span className="production-eyebrow">FORTIFIED DOORWORKS</span><h1>Production</h1><p>{email}</p></div><button className="production-icon-button" aria-label="Sign out" title="Sign out" onClick={async () => { await supabase.auth.signOut(); setEmail(""); setSessions([]); setProjects([]); setAuthenticated(false); setView("production"); openedLabel.current = ""; }}><LogOut size={19}/></button></header>
    <nav className="production-kind-picker" aria-label="Field app">
      {([["production", "Production"], ["installation", "Installation"], ["pickup", "Will Call"], ["report", "Piece rate"]] as const).map(([value, label]) =>
        <button key={value} type="button" aria-pressed={view === value} className={view === value ? "selected" : ""} onClick={() => { setView(value); setMessage(""); setError(""); }}>{label}</button>)}
    </nav>
    {view === "report" && <PieceRateReport email={email} manager={manager} refreshKey={reportRevision}/>}
    {view !== "report" && <form className="production-card" onSubmit={submitLabel}>
      <label>Scan or paste a label link<input type="text" value={scanInput} required onChange={(event) => setScanInput(event.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false}/></label>
      <button className="production-secondary" disabled={busy}>Open label</button>
      <p>Use your phone camera to open the QR link, or use a scanner that enters the link in this field.</p>
      {scanError && <p role="alert" className="production-scan-warning">{scanError}</p>}
    </form>}

    {view === "production" && <section className="production-shift-card"><div className="production-status-icon"><Clock3 size={21}/></div><div className="production-shift-copy"><strong>{shift ? "Shift in progress" : "Ready to start"}</strong><span>{shift ? `Started ${new Date(shift.started_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${formatProductionDuration(elapsed(shift, now))} elapsed` : "Start your shift before recording work."}</span></div>{shift ? <button className="production-stop" disabled={busy || !!task} onClick={() => void stop(shift)}><Square size={16}/> End</button> : <button className="production-primary production-start" disabled={busy} onClick={() => void startShift()}><Play size={16}/> Start shift</button>}</section>}
    {(fieldMode || (view === "production" && shift)) && <>
      <section className="production-card"><div className="production-card-title"><DoorOpen size={19}/><h2>{view === "pickup" ? "Choose the item being picked up" : view === "installation" ? "Choose the item to install" : "Choose your work"}</h2></div><label>Project<select value={activeProject} onChange={(event) => { setActiveProject(event.target.value); setActivePhase(""); setOpeningId(""); setScannedOpening(null); setScanError(""); }}><option value="">Select a project</option>{projects.filter((row) => row.status !== "Archived" && permitsProject(row)).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>{project && <label>Phase<select value={phase?.id || ""} onChange={(event) => { setActivePhase(event.target.value); setOpeningId(""); setScannedOpening(null); setScanError(""); }}>{phases.map((row: ProjectPhase) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}{phase && <label>Opening<select value={openingId} onChange={(event) => { setOpeningId(event.target.value); setScannedOpening(null); setScanError(""); }}><option value="">Select an opening</option>{openings.map((row) => <option key={row.id} value={row.id}>{str(row.name)} · {str(row.width)} × {str(row.height)}</option>)}</select></label>}
        {scanMatchesCurrent && opening && <section className="production-scan-confirm" aria-label="Scanned opening confirmation"><span className="production-scan-eyebrow"><CheckCircle2 size={17}/> Scanned label · please verify</span><strong>{str(opening.name)}</strong><span className="production-scan-project">{project?.name} · {phase?.name}</span><span className="production-scan-details">{[`${str(opening.width) || "—"} × ${str(opening.height) || "—"}`, str(opening.handing), str(opening.frameType)].filter(Boolean).join(" · ")}</span><span className="production-scan-kind">{workKind[0].toUpperCase() + workKind.slice(1)} {view === "pickup" ? "pickup" : view === "installation" ? "installation" : "work"}</span></section>}
        <div className="production-kind-picker" aria-label="Work type">{([ ["frame", "Frame"], ["door", "Door"], ["hardware", "Hardware"] ] as const).map(([kind, label]) => <button key={kind} className={workKind === kind ? "selected" : ""} onClick={() => { setWorkKind(kind); if (kind !== workKind) setScannedOpening(null); }}>{label}</button>)}</div>
        {fieldMode ? (
          <button className="production-primary production-full-button" disabled={busy || !opening || !fulfillmentApplies(opening, workKind) || !!phase?.data.milestones[opening.id]?.[stage]} onClick={() => void confirmFulfillment()}>
            <CheckCircle2 size={18}/>{phase?.data.milestones[opening?.id || ""]?.[stage] ? "Already recorded" : `Confirm ${workKind} ${view === "pickup" ? "picked up" : "installed"}`}
          </button>
        ) : task && task.work_kind !== "coded" ? <button className="production-primary production-full-button" disabled={busy} onClick={() => void stop(task)}><Square size={18}/> Finish {task.work_kind} · {task.opening_mark}</button> : task?.work_kind === "coded" ? <button className="production-stop production-full-button" disabled={busy} onClick={() => void stop(task)}>Submit {task.coded_category}</button> : <button className="production-primary production-full-button" disabled={busy || !opening} onClick={() => void startTask(workKind)}><Play size={18}/> Start {workKind} work</button>}
      </section>
      {view === "production" && !task && <section className="production-card production-coded"><label>Coded work<select value={codedCategory} onChange={(event) => setCodedCategory(event.target.value)}>{codedCategories.map((category) => <option key={category}>{category}</option>)}</select></label><button className="production-secondary production-full-button" disabled={busy} onClick={() => void startTask("coded")}><Play size={17}/> Start coded time</button></section>}
      {view === "production" && task && <section className="production-active-card"><CheckCircle2 size={19}/><span><strong>Timer running</strong><small>{task.work_kind === "coded" ? task.coded_category : `${task.work_kind} · ${task.opening_mark}`} · {formatProductionDuration(elapsed(task, now))}</small></span></section>}
    </>}
    {view === "production" && <section className="production-recent"><h2>Recent activity</h2>{ownSessions.slice(0, 8).map((row) => <div className="production-recent-row" key={row.id}><span className="production-recent-mark">{row.work_kind === "shift" ? "S" : row.work_kind === "coded" ? "C" : row.work_kind[0].toUpperCase()}</span><span className="production-recent-copy"><strong>{row.work_kind === "shift" ? "Shift" : row.work_kind === "coded" ? row.coded_category : `${row.work_kind} · ${row.opening_mark}`}</strong><small>{new Date(row.started_at).toLocaleDateString([], { month: "short", day: "numeric" })} · {row.status.replaceAll("_", " ")}</small></span><span className="production-recent-duration">{row.ended_at ? formatProductionDuration(elapsed(row, now)) : formatProductionDuration(elapsed(row, now))}</span></div>)}</section>}
    {(error || message) && <p role={error ? "alert" : "status"} className={error ? "production-error" : "production-message"}>{error || message}</p>}
    <footer className="production-app-footer"><Link href="/">Open project workspace</Link></footer>
  </main>;
}
