"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { canSuggestHardwareGroups, type HardwareScheduleEvidence } from "@/lib/hardware-group-library";
import { supabase } from "@/lib/supabase";
import type { Row } from "@/lib/types";
import { HardwareGroupPicker, type AddHardwareGroup } from "./hardware-group-picker";

const runningStatuses = new Set(["queued", "indexing", "locating", "extracting"]);

export function PhaseHardwareGroups({ projectId, phaseId, openings, onAdd, onExtractionComplete }: {
  projectId: string;
  phaseId: string;
  openings: Row[];
  onAdd: AddHardwareGroup;
  onExtractionComplete: () => Promise<void>;
}) {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [error, setError] = useState("");
  const refreshPhase = useEffectEvent(onExtractionComplete);

  useEffect(() => {
    let current = true;
    let loading = false;
    let polling = false;
    let timer: number | undefined;
    let completedJobId: string | undefined;

    async function refresh() {
      if (loading) return;
      loading = true;
      window.clearTimeout(timer);
      const result = await supabase.from("document_extraction_jobs")
        .select("id,status,hardwareGroups:analysis->hardwareGroups,scheduleSearch:analysis->scheduleSearch,project_documents!inner(archived_at)")
        .eq("project_id", projectId)
        .eq("phase_id", phaseId)
        .is("project_documents.archived_at", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle()
        .overrideTypes<HardwareScheduleEvidence & { id: string; status: string }, { merge: false }>();
      if (!current) return;
      loading = false;
      if (result.error) {
        setError("Could not check for hardware suggestions.");
        if (polling) timer = window.setTimeout(refresh, 8000);
        return;
      }
      setError("");
      const job = result.data;
      polling = !!job && runningStatuses.has(job.status);
      if (!job) {
        setShowSuggestions(false);
        return;
      }
      setShowSuggestions(canSuggestHardwareGroups(job.status === "complete", job));
      if (job.status === "complete" && job.id !== completedJobId) {
        completedJobId = job.id;
        try {
          await refreshPhase();
        } catch {
          completedJobId = undefined;
          if (current) setError("Could not refresh the extracted openings.");
        }
      }
      if (current && polling) timer = window.setTimeout(refresh, 8000);
    }

    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      current = false;
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [projectId, phaseId]);

  return <>
    {error && <p role="status" className="muted">{error}</p>}
    {showSuggestions
      ? <HardwareGroupPicker openings={openings} onAdd={onAdd} suggested />
      : <details className="hardware-group-chooser">
          <summary>Use a library group</summary>
          <HardwareGroupPicker openings={openings} onAdd={onAdd} />
        </details>}
  </>;
}
