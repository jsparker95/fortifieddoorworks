import { createHash } from "node:crypto";

const templateUrl = "https://oregondoor.com/wp-content/uploads/2026/08/Form-Order-4-Tab-Oregon-Door-2026-PA-2.xlsx";
const templateHash = "4a31487710f9c385183ef2b61ed0c770664fe9839cfc7fdb505e52782f7c58aa";

export async function GET() {
  try {
    const source = await fetch(templateUrl, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(7000) });
    if (!source.ok) throw new Error("Supplier workbook unavailable.");
    const worksheet = await source.arrayBuffer();
    if (createHash("sha256").update(new Uint8Array(worksheet)).digest("hex") !== templateHash) {
      return Response.json({ error: "Oregon Door changed its workbook. The field mapping must be checked against the new version." }, { status: 502 });
    }
    return new Response(worksheet, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
  } catch {
    return Response.json({ error: "Could not load the Oregon Door order form. Try again later." }, { status: 502 });
  }
}
