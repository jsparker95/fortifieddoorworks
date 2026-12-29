"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, PanelRightClose, PanelRightOpen, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Kind, ProjectDocument, ProjectPhase, Row } from "@/lib/types";
import { projectFileFolders, type InstallerPlanPage, type ProjectFileFolder } from "@/lib/project-file-folders";
import type { AddHardwareGroup } from "./hardware-group-picker";
import { DocumentManager } from "./document-manager";

export function ProjectFileDialog({ document, phases, activePhaseId, onClose, onUpdated, onApply, onProgressSaved, canRemove, onPin, onAddHardwareGroup }: {
  document: ProjectDocument; phases: ProjectPhase[]; activePhaseId: string;
  onClose: () => void; onUpdated: (document: ProjectDocument) => void;
  canRemove: boolean;
  onPin: (phaseId: string, page: InstallerPlanPage) => Promise<void>;
  onProgressSaved?: () => Promise<void>;
  onAddHardwareGroup: (phaseId: string, ...args: Parameters<AddHardwareGroup>) => Promise<void>;
  onApply: (phaseId: string, rows: Partial<Record<Kind, Row[]>>, onlyIfEmpty?: boolean) => boolean | void | Promise<boolean | void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const latestDocument = useRef(document);
  useEffect(() => { latestDocument.current = document; }, [document]);
  const [name, setName] = useState(document.file_name);
  const [tab, setTab] = useState<"details" | "extraction">("details");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [folder, setFolder] = useState(document.folder || "");
  const [revision, setRevision] = useState(document.revision_label || "");
  const [sheet, setSheet] = useState("");
  const [page, setPage] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [description, setDescription] = useState(document.description || "");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [phaseId, setPhaseId] = useState(phases.some((phase) => phase.id === document.phase_id) ? document.phase_id! : activePhaseId);
  const phase = phases.find((item) => item.id === phaseId);
  useEffect(() => { setDescription(document.description || ""); }, [document.description]);
  const extension = document.storage_path.split(".").pop()?.toLowerCase();
  const previewable = ["pdf", "png", "jpg", "jpeg", "txt"].includes(extension || "");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const previousOverflow = window.document.body.style.overflow;
    window.document.body.style.overflow = "hidden";
    return () => { element?.close(); window.document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      const { data, error } = await supabase.storage.from("project-documents").createSignedUrl(document.storage_path, 3600);
      if (!alive) return;
      if (error || !data?.signedUrl) setError(error?.message || "Could not load the preview.");
      else setUrl(data.signedUrl);
    }
    void load();
    const timer = window.setInterval(() => void load(), 45 * 60 * 1000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [document.storage_path]);

  async function rename() {
    const fileName = name.trim();
    if (!fileName || fileName.length > 255 || /[/\\]/.test(fileName)) {
      setError("Enter a file name of 1–255 characters without slashes."); return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      const { data, error } = await supabase.from("project_documents").update({ file_name: fileName, description: description.trim(), folder: folder || null, revision_label: revision.trim() })
        .eq("id", document.id).eq("project_id", document.project_id).select("*").single();
      if (error) throw error;
      onUpdated(data as ProjectDocument); setName(fileName); setDescription(data.description || ""); setNotice("File details saved.");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not rename this file."); }
    finally { setSaving(false); }
  }

  async function pin() {
    const number = Number(page);
    if (!phase || !sheet.trim() || !Number.isSafeInteger(number) || number < 1 ||
        (document.page_count && number > document.page_count)) {
      setError("Choose a phase, enter a sheet label, and use a valid PDF page number.");
      return;
    }
    setSaving(true); setError(""); setNotice("");
    try {
      await onPin(phase.id, { documentId: document.id, page: number, sheet: sheet.trim(), revision: document.revision_label });
      setNotice("Installer shortcut saved.");
      setPage(""); setSheet("");
    } catch (failure) {
      setError((failure as { message?: string }).message || "Could not save the shortcut.");
    } finally { setSaving(false); }
  }

  async function remove() {
    setSaving(true); setError("");
    try {
      const result = await supabase.rpc("archive_project_file", { p_project_id: document.project_id, p_document_id: document.id });
      if (result.error) throw result.error;
      onClose();
    } catch (failure) {
      setError((failure as { message?: string }).message || "Could not remove this file.");
    } finally { setSaving(false); }
  }

  const isPdf = extension === "pdf";
  const sidebarToggleLabel = sidebarCollapsed ? "Expand file settings" : "Collapse file settings";
  const hasChanges = name.trim() !== document.file_name || description.trim() !== (document.description || "") ||
    folder !== (document.folder || "") || revision.trim() !== (document.revision_label || "");
  const linked = phases.some((item) => item.data.installerPlanPages?.some((shortcut) => shortcut.documentId === document.id));
  return <dialog ref={dialog} className="editor project-file-dialog" aria-labelledby="project-file-title" onCancel={onClose}>
    <header className="project-file-dialog-heading">
      <div><h2 id="project-file-title">{document.file_name}</h2><p>{document.page_count ? `${document.page_count} pages · ` : ""}{document.status.replaceAll("_", " ")}</p></div>
      <div className="actions">
        {url && <a className="button secondary" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Open in new tab</a>}
        {isPdf && <button type="button" className="icon-button" aria-label={sidebarToggleLabel} title={sidebarToggleLabel}
          aria-expanded={!sidebarCollapsed} aria-controls="project-file-sidebar" onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}>
          {sidebarCollapsed ? <PanelRightOpen size={20} aria-hidden="true" /> : <PanelRightClose size={20} aria-hidden="true" />}
        </button>}
        <button type="button" className="icon-button" aria-label="Close file details" onClick={onClose}><X size={20} /></button>
      </div>
    </header>
    <div className="project-file-view" data-sidebar-collapsed={sidebarCollapsed}>
      <div className="project-file-preview">
        {!url ? <p>{error ? "Preview could not be loaded. Close and reopen this file to try again." : "Loading file preview…"}</p> : previewable ?
          <iframe title={`Preview of ${document.file_name}`} src={url} /> :
          <p>A preview is unavailable for this format. Open it in a new tab to view or download it.</p>}
      </div>
      <aside id="project-file-sidebar" className="project-file-sidebar" aria-label="File settings and extraction" hidden={sidebarCollapsed}>
        <nav className="project-file-tabs" aria-label="File sections">
          <button type="button" aria-pressed={tab === "details"} onClick={() => setTab("details")}>File details</button>
          {isPdf && <button type="button" aria-pressed={tab === "extraction"} onClick={() => setTab("extraction")}>Extraction</button>}
        </nav>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="success-note" role="status">{notice}</p>}
        <div hidden={tab !== "details"} className="project-file-sidebar-content">
          <form className="project-file-rename" onSubmit={(event) => { event.preventDefault(); void rename(); }}>
            <label>File name<input value={name} maxLength={255} onChange={(event) => setName(event.target.value)} /></label>
            <label>Document description<textarea value={description} maxLength={1800} rows={3} onChange={(event) => setDescription(event.target.value)} /></label>
            <label>Folder<select value={folder} onChange={(event) => setFolder(event.target.value as ProjectFileFolder | "")}>
              <option value="">Unfiled</option>
              {projectFileFolders.map((value) => <option key={value}>{value}</option>)}
            </select></label>
            <label>Revision<input value={revision} maxLength={80} onChange={(event) => setRevision(event.target.value)} /></label>
            <button className="button" disabled={saving || !hasChanges}>{saving ? "Saving…" : "Save details"}</button>
          </form>
          {isPdf && <form className="project-file-sheet" onSubmit={(event) => { event.preventDefault(); void pin(); }}>
            <h3>Installer plan shortcut</h3>
            <label>Phase<select value={phaseId} onChange={(event) => setPhaseId(event.target.value)}>
              {phases.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <label>Sheet label<input required maxLength={100} value={sheet} onChange={(event) => setSheet(event.target.value)} placeholder="A101 · Floor 1" /></label>
            <label>PDF page<input required type="number" min={1} max={document.page_count || undefined} value={page} onChange={(event) => setPage(event.target.value)} /></label>
            <button className="button secondary" disabled={!phase || saving}>Add shortcut to phase</button>
          </form>}
          {canRemove && <div className="project-file-sheet">
            {confirmRemove ? <>
              <p>{linked || document.analysis ? "Removing this file hides its installer shortcuts. Extraction evidence and existing drafts are retained." : "Remove this file from the project library?"}</p>
              <div className="actions"><button type="button" className="button secondary" disabled={saving} onClick={() => void remove()}>Confirm removal</button>
                <button type="button" className="button secondary" onClick={() => setConfirmRemove(false)}>Cancel</button></div>
            </> : <button type="button" className="button secondary" onClick={() => setConfirmRemove(true)}>Remove file</button>}
          </div>}
        </div>
        {isPdf && <div hidden={tab !== "extraction"} className="project-file-sidebar-content">
          <label className="project-file-phase">Extraction target phase
            <select value={phaseId} onChange={(event) => setPhaseId(event.target.value)}>
              {phases.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          {phase ? <DocumentManager key={`${document.id}:${phase.id}`} projectId={document.project_id} phaseId={phase.id} phaseName={phase.name}
            document={document} phaseRows={phase.data} onProgressSaved={onProgressSaved} onAddHardwareGroup={(...args) => onAddHardwareGroup(phase.id, ...args)} onApply={(rows, onlyIfEmpty) => onApply(phase.id, rows, onlyIfEmpty)}
            onAnalyzed={(analysis, nextDescription, status) => onUpdated({ ...latestDocument.current, analysis, description: nextDescription, status, page_count: Number(analysis.indexedPageCount) || document.page_count })} /> :
            <p>Create a project phase before extracting openings.</p>}
        </div>}
      </aside>
    </div>
  </dialog>;
}
