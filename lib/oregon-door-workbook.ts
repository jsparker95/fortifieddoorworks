import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { activePhase } from "./phases";
import { eligible, openingHasDoor, str } from "./production";
import type { Project } from "./types";

const orderSheet = "xl/worksheets/sheet1.xml";
const xlsxMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const xmlEscape = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[<>&]/g, (character) =>
  character === "<" ? "&lt;" : character === ">" ? "&gt;" : "&amp;");

function verifiedSize(value: string | undefined) {
  return value && /^\d+(?:\.\d+)?$/.test(value.trim()) && Number(value) > 0 ? Number(value) : "";
}

export function fillOregonOrderWorkbook(template: Uint8Array, project: Project, orderedBy = "") {
  const phase = activePhase(project.data);
  const openings = new Map(phase.data.openings.filter((opening) => eligible(opening) && openingHasDoor(opening)).map((opening) => [opening.id, opening]));
  const orders = (phase.data.woodDoorOrders || []).filter((order) => /\boregon\b/i.test(order.manufacturer) && openings.has(order.openingId));
  if (!orders.length) throw new Error("Add a reviewed wood door order with Oregon Door as its manufacturer.");

  const workbook = unzipSync(template);
  if (!workbook[orderSheet]) throw new Error("The Oregon Door order sheet is missing.");
  const sheet = strFromU8(workbook[orderSheet]);
  // Shared-string index 14 is the Mark label in the revision validated by the template endpoint.
  const markRows = Array.from(sheet.matchAll(/<c r="A(\d+)"[^>]* t="s"><v>14<\/v><\/c>/g), (match) => Number(match[1]));
  if (orders.length > markRows.length) throw new Error(`The supplier workbook has ${markRows.length} order lines. Export smaller phases.`);

  const cells: Record<string, string | number> = {
    C6: "Fortified Doorworks",
    I11: project.name,
    O9: orderedBy || project.pm,
    B19: `Draft for review — ${phase.name}. Verify all dimensions, handing, machining and purchase details before submitting.`,
  };
  for (const [index, order] of orders.entries()) {
    const opening = openings.get(order.openingId)!;
    const mark = markRows[index];
    const line = mark - 1;
    const machining = phase.data.machiningSpecs?.find((item) => item.openingId === opening.id);
    const quantity = Number(order.orderQuantity);
    cells[`B${line}`] = Number.isSafeInteger(quantity) && quantity > 0 ? quantity : "";
    cells[`C${line}`] = verifiedSize(order.netWidth);
    cells[`E${line}`] = verifiedSize(order.netHeight);
    cells[`G${line}`] = order.thickness;
    cells[`H${line}`] = order.species;
    cells[`K${line}`] = order.finish;
    cells[`M${line}`] = order.core;
    cells[`N${line}`] = str(opening.fire);
    cells[`R${line}`] = str(opening.handing);
    cells[`C${mark}`] = str(opening.name);
    cells[`C${mark + 1}`] = [
      order.cut && `Cut: ${order.cut}`, order.grade && `Grade: ${order.grade}`, order.glazing && `Glazing: ${order.glazing}`,
      machining?.hingeLocations && `Hinge locations: ${machining.hingeLocations}`,
      machining?.lockBackset && `Lock backset: ${machining.lockBackset}`,
      machining?.lockHeight && `Lock height: ${machining.lockHeight}`, machining?.closerPrep,
      machining?.exitDevicePrep, machining?.otherPrep, order.notes,
    ].filter(Boolean).join(" · ");
  }

  const seen = new Set<string>();
  const filled = sheet.replace(/<c r="([A-Z]+\d+)"([^<>]*?)\/>/g, (original, address: string, attrs: string) => {
    const value = cells[address];
    if (value === undefined || value === "") return original;
    seen.add(address);
    return typeof value === "number" ? `<c r="${address}"${attrs}><v>${value}</v></c>`
      : `<c r="${address}"${attrs} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
  });
  if (Object.entries(cells).some(([address, value]) => value !== "" && !seen.has(address))) {
    throw new Error("The supplier workbook fields do not match the expected revision.");
  }
  workbook[orderSheet] = strToU8(filled);
  return zipSync(workbook, { level: 6 });
}

export async function createOregonOrderFile(project: Project, orderedBy?: string) {
  const response = await fetch("/api/templates/oregon-door");
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "The supplier workbook could not be loaded.");
  const bytes = fillOregonOrderWorkbook(new Uint8Array(await response.arrayBuffer()), project, orderedBy);
  const name = project.name.replace(/[^a-z0-9-]/gi, "_");
  return new File([new Uint8Array(bytes)], `${name}-Oregon-Door-order.xlsx`, { type: xlsxMime });
}
