"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { extractionPromptDefaults, extractionPromptLabels, extractionPromptTasks, type ExtractionPrompt } from "@/lib/extraction-prompts";

export function ExtractionPromptSettings({ writable, demo }: { writable: boolean; demo: boolean }) {
  const [rows, setRows] = useState<ExtractionPrompt[]>([]);
  const [task, setTask] = useState(extractionPromptTasks[0]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let alive = true;
    if (demo) {
      setRows(extractionPromptTasks.map((key) => ({ task: key, instructions: extractionPromptDefaults[key], version: 1 })));
      return;
    }
    void supabase.from("extraction_prompts").select("*").then(({ data, error }) => {
      if (!alive) return;
      if (error) setMessage(error.message);
      else setRows(data as ExtractionPrompt[]);
    });
    return () => { alive = false; };
  }, [demo]);
  const current = rows.find((row) => row.task === task);
  useEffect(() => { setDraft(current?.instructions || ""); }, [current]);
  async function save(instructions: string) {
    if (!current || !writable || !instructions.trim() || saving) return;
    setSaving(true);
    setMessage("");
    try {
      let next = { ...current, instructions: instructions.trim(), version: current.version + 1 };
      if (!demo) {
        const result = await supabase.from("extraction_prompts").update({ instructions })
          .eq("task", task).eq("version", current.version).select().maybeSingle();
        if (result.error) throw result.error;
        if (!result.data) throw new Error("This prompt changed in another session. Reopen Settings to load its latest version.");
        next = result.data as ExtractionPrompt;
      }
      setRows((items) => items.map((row) => row.task === task ? next : row));
      setMessage(`Saved version ${next.version}.`);
    } catch (error) {
      setMessage((error as { message?: string }).message || "Unable to save the prompt.");
    } finally { setSaving(false); }
  }
  return <section className="panel">
    <div className="panel-heading"><div><h2>AI Prompts</h2><p>The worker uses the latest saved instructions for each model-assisted extraction section.</p></div></div>
    <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void save(draft); }}>
      <label>Extraction task<select value={task} disabled={saving} onChange={(event) => {
        const next = extractionPromptTasks.find((key) => key === event.target.value);
        if (next) { setTask(next); setMessage(""); }
      }}>{extractionPromptTasks.map((key) => <option key={key} value={key}>{extractionPromptLabels[key]}</option>)}</select></label>
      {current && <label className="wide">Instructions · version {current.version}
        <textarea rows={7} required maxLength={6000} readOnly={!writable} value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>}
      {current && writable && <div className="actions">
        <button className="button" disabled={saving || !draft.trim() || draft.trim() === current.instructions}>Save prompt</button>
        <button className="button secondary" type="button" disabled={saving || extractionPromptDefaults[task] === current.instructions}
          onClick={() => void save(extractionPromptDefaults[task])}>Restore default</button>
      </div>}
      {message && <p role="status">{message}</p>}
    </form>
  </section>;
}
