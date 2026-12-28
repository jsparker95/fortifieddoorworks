"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { ProjectDocument } from "@/lib/types";

export function CloseoutPacketBuilder({ projectId, busy, demo, letterReady, onBuild }: {
  projectId: string;
  busy: boolean;
  demo: boolean;
  letterReady: boolean;
  onBuild: (attachments: ProjectDocument[], includeLetter: boolean) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<ProjectDocument[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [includeLetter, setIncludeLetter] = useState(true);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!open || demo) return;
    let live = true;
    void supabase.from("project_documents").select("*").eq("project_id", projectId)
      .is("archived_at", null).order("file_name").then(({ data, error }) => {
        if (!live) return;
        if (error) setMessage(error.message);
        else setFiles((data as ProjectDocument[]).filter((file) => /\.pdf$/i.test(file.storage_path)));
      });
    return () => { live = false; };
  }, [open, demo, projectId]);

  function reorder(id: string, delta: number) {
    setSelected((previous) => {
      const index = previous.indexOf(id);
      const next = [...previous];
      [next[index], next[index + delta]] = [next[index + delta], next[index]];
      return next;
    });
  }

  async function build() {
    const attachments = selected.flatMap((id) => files.find((file) => file.id === id) || []);
    setMessage("");
    try {
      await onBuild(attachments, includeLetter);
      setMessage("Manual saved and downloaded.");
    } catch (error) {
      setMessage((error as { message?: string }).message || "Could not build the manual.");
    }
  }

  return <details className="panel" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Operations and maintenance manual</summary>
    <label><input type="checkbox" checked={includeLetter} onChange={(event) => setIncludeLetter(event.target.checked)} /> Include the project warranty and O&amp;M letter</label>
    {includeLetter && !letterReady && <p>Complete the project letter before including it.</p>}
    {!!files.length && <fieldset><legend>Supporting PDFs from project files</legend>
      {files.map((file) => <label key={file.id}><input type="checkbox" checked={selected.includes(file.id)} disabled={busy}
        onChange={(event) => setSelected((current) => event.target.checked ? [...current, file.id] : current.filter((id) => id !== file.id))} /> {file.file_name}</label>)}
    </fieldset>}
    {!!selected.length && <ol>{selected.map((id, i) => <li key={id}>
      {files.find((file) => file.id === id)?.file_name}
      <button type="button" className="button secondary" aria-label={`Move attachment ${i + 1} up`} disabled={busy || i === 0} onClick={() => reorder(id, -1)}>Up</button>
      <button type="button" className="button secondary" aria-label={`Move attachment ${i + 1} down`} disabled={busy || i === selected.length - 1} onClick={() => reorder(id, 1)}>Down</button>
    </li>)}</ol>}
    <button type="button" className="button" disabled={busy || (includeLetter && !letterReady) || (!includeLetter && !selected.length)}
      onClick={() => void build()}>Build manual PDF</button>
    {message && <p role="status">{message}</p>}
  </details>;
}
