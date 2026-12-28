"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { InstallerPlanPage } from "@/lib/project-file-folders";

export function InstallerPlanPages({ projectId, pages, onRemove }: {
  projectId: string;
  pages: InstallerPlanPage[];
  onRemove?: (page: InstallerPlanPage) => void;
}) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const ids = [...new Set(pages.map((page) => page.documentId))];
    if (!ids.length) return;
    async function load() {
      const result = await supabase.from("project_documents").select("id,storage_path").eq("project_id", projectId)
        .in("id", ids).is("archived_at", null);
      if (!live) return;
      if (result.error) { setFailed(true); return; }
      const signed = await Promise.all(result.data.map(async (file) => [file.id,
        (await supabase.storage.from("project-documents").createSignedUrl(file.storage_path, 3600)).data?.signedUrl || ""]));
      if (live) { setLinks(Object.fromEntries(signed)); setFailed(false); }
    }
    void load();
    const timer = window.setInterval(() => void load(), 45 * 60 * 1000);
    return () => { live = false; window.clearInterval(timer); };
  }, [pages, projectId]);
  if (!pages.length) return null;
  return <section className="panel project-files-panel">
    <div className="panel-heading"><h2>Installer plan sheets</h2></div>
    {failed && <p role="alert">Could not load the plan sheets.</p>}
    <ul className="install-plan-list">{pages.map((page) => {
      const url = links[page.documentId];
      const label = `${page.sheet} · PDF page ${page.page}${page.revision ? ` · ${page.revision}` : ""}`;
      return <li key={`${page.documentId}:${page.page}`}>
        {url ? <a className="button secondary" href={`${url}#page=${page.page}`} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} />{label}</a> : <span>{label} · Link unavailable</span>}
        {onRemove && <button type="button" className="button secondary" onClick={() => onRemove(page)}>Remove shortcut</button>}
      </li>;
    })}</ul>
  </section>;
}
