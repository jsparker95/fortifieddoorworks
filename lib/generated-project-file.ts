import { supabase } from "./supabase";
import { activePhase } from "./phases";
import { RESUMABLE_UPLOAD_THRESHOLD, uploadLargeProjectFile } from "./project-file-upload";
import type { Project } from "./types";

export async function saveGeneratedProjectFile(project: Project, type: string, file: File) {
  const id = crypto.randomUUID();
  const revision = new Date().toISOString().replace("T", " ").replace("Z", " UTC");
  const extension = /\.xlsx$/i.test(file.name) ? "xlsx" : "pdf";
  const filename = `${file.name.replace(/\.(?:pdf|xlsx)$/i, "").slice(0, 206)} · ${revision}.${extension}`;
  const path = `${project.id}/project/${id}/document.${extension}`;
  const storage = supabase.storage.from("project-documents");
  if (file.size > RESUMABLE_UPLOAD_THRESHOLD) {
    const session = await supabase.auth.getSession();
    if (!session.data.session) throw new Error("Sign in again to save this document.");
    await uploadLargeProjectFile(file, path, session.data.session.access_token, () => {});
  } else {
    const uploaded = await storage.upload(path, file, { contentType: file.type });
    if (uploaded.error) throw uploaded.error;
  }
  const saved = await supabase.from("project_documents").insert({
    id,
    project_id: project.id,
    phase_id: null,
    folder: "Project Compliance",
    file_name: filename,
    storage_path: path,
    document_type: "project_file",
    revision_label: revision,
    description: `${type === "labels" ? "Labels and QR codes" : type} · ${activePhase(project.data).name}`,
    status: "uploaded",
  });
  if (saved.error) {
    await storage.remove([path]);
    throw saved.error;
  }
}
