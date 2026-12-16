import {
  canIssueCloseoutLetter, emptyCloseoutLetter, incompleteRoughOpenings, roughOpeningRows,
} from "@/lib/contractor-documents";
import styles from "./contractor-documents.module.css";
import { activePhase } from "@/lib/phases";
import { eligible, str } from "@/lib/production";
import type { Project, ProjectData, Row } from "@/lib/types";

export function ContractorDocuments({ project, contractor, busy, onChange, onDownload }: {
  project: Project;
  contractor?: string;
  busy: boolean;
  onChange: (data: ProjectData) => void;
  onDownload: (type: string) => void;
}) {
  const { data } = project;
  const openings = data.openings.filter(eligible)
    .sort((a, b) => str(a.name).localeCompare(str(b.name), undefined, { numeric: true }));
  const included = roughOpeningRows(openings);
  const missing = incompleteRoughOpenings(included);
  const closeout = { ...emptyCloseoutLetter, ...data.closeoutLetter };
  const updateOpening = (id: string, patch: Partial<Row>) => {
    onChange({ ...data, openings: data.openings.map((opening) => opening.id === id ? { ...opening, ...patch } : opening) });
  };
  return <div className={styles.documents}>
    <details className="panel">
      <summary>Rough-opening schedule</summary>
      <p>Enter the verified rough width and height in decimal inches for {activePhase(data).name}. Clear Include for openings outside the schedule’s scope.</p>
      {openings.length > 0 && <div className="table-scroll"><table>
        <thead><tr><th>Opening</th><th>Include</th><th>Width (in.)</th><th>Height (in.)</th><th>Location or note</th></tr></thead>
        <tbody>{openings.map((row) => {
          const name = str(row.name);
          const omit = Boolean(row.omitFromRoughOpening);
          return <tr key={row.id}>
            <th scope="row">{name}</th>
            <td><input type="checkbox" checked={!omit} aria-label={`Include ${name}`} onChange={(e) => updateOpening(row.id, { omitFromRoughOpening: !e.target.checked })}/></td>
            <td><input inputMode="decimal" disabled={omit} value={str(row.roughOpeningWidth)} aria-label={`Rough width for ${name}`} onChange={(e) => updateOpening(row.id, { roughOpeningWidth: e.target.value })}/></td>
            <td><input inputMode="decimal" disabled={omit} value={str(row.roughOpeningHeight)} aria-label={`Rough height for ${name}`} onChange={(e) => updateOpening(row.id, { roughOpeningHeight: e.target.value })}/></td>
            <td><input disabled={omit} value={str(row.roughOpeningNote)} aria-label={`Rough-opening note for ${name}`} onChange={(e) => updateOpening(row.id, { roughOpeningNote: e.target.value })}/></td>
          </tr>;
        })}</tbody>
      </table></div>}
      <p>{!included.length ? "Choose the openings to include." : missing.length ? `${missing.length} of ${included.length} included openings still need valid dimensions.` : `${included.length} openings ready to export.`}</p>
      <button className="button" disabled={busy || !included.length || !!missing.length} onClick={() => onDownload("Rough-opening schedule")}>Download schedule PDF</button>
    </details>
    <details className="panel">
      <summary>Warranty and O&amp;M letter</summary>
      <p>The letter uses this project’s details and your approved warranty and operations and maintenance language.</p>
      <div className={styles.fields}>
        <label>Recipient<input value={closeout.recipient} placeholder={contractor || "Contractor or owner"} onChange={(e) => onChange({ ...data, closeoutLetter: { ...closeout, recipient: e.target.value } })}/></label>
        <label>Issue date<input type="date" value={closeout.issueDate} onChange={(e) => onChange({ ...data, closeoutLetter: { ...closeout, issueDate: e.target.value } })}/></label>
        <label>Warranty start, if applicable<input type="date" value={closeout.warrantyStart} onChange={(e) => onChange({ ...data, closeoutLetter: { ...closeout, warrantyStart: e.target.value } })}/></label>
        <label>Authorized signer<input value={closeout.signedBy} onChange={(e) => onChange({ ...data, closeoutLetter: { ...closeout, signedBy: e.target.value } })}/></label>
        <label className={styles.full}>Warranty terms<textarea rows={6} value={closeout.warranty} onChange={(e) => onChange({ ...data, closeoutLetter: { ...closeout, warranty: e.target.value } })}/></label>
        <label className={styles.full}>Operations and maintenance instructions<textarea rows={6} value={closeout.operations} onChange={(e) => onChange({ ...data, closeoutLetter: { ...closeout, operations: e.target.value } })}/></label>
      </div>
      <button className="button" disabled={busy || !canIssueCloseoutLetter(closeout, contractor)} onClick={() => onDownload("Warranty and O&M letter")}>Download letter PDF</button>
    </details>
  </div>;
}
