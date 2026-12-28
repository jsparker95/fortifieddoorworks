import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export type CloseoutAttachment = { name: string; bytes: Uint8Array };

export async function assembleCloseoutPacket(projectName: string, attachments: CloseoutAttachment[]) {
  if (!attachments.length) throw new Error("Choose at least one PDF for the O&M manual.");
  const packet = await PDFDocument.create();
  const regular = await packet.embedFont(StandardFonts.Helvetica);
  const bold = await packet.embedFont(StandardFonts.HelveticaBold);
  const color = rgb(.12, .16, .2);
  const perContentsPage = 24;
  const coverPages = Array.from({ length: Math.ceil(attachments.length / perContentsPage) }, () => packet.addPage([612, 792]));
  const safeText = (value: string) => Array.from(value).map((letter) => {
    try { regular.encodeText(letter); return letter; } catch { return "?"; }
  }).join("");
  const fit = (value: string, limit: number, size: number) => {
    let result = safeText(value);
    while (result.length > 1 && regular.widthOfTextAtSize(result, size) > limit) result = result.slice(0, -1);
    return result === safeText(value) ? result : result.slice(0, -3) + "...";
  };
  for (const page of coverPages) {
    page.drawText("FORTIFIED DOORWORKS", { x: 54, y: 736, size: 11, font: bold, color });
    page.drawText("Operations and Maintenance Manual", { x: 54, y: 700, size: 21, font: bold, color });
    page.drawText(fit(projectName, 505, 14), { x: 54, y: 674, size: 14, font: regular, color });
    page.drawText("CONTENTS", { x: 54, y: 637, size: 10, font: bold, color });
  }
  for (const [index, attachment] of attachments.entries()) {
    let source: PDFDocument;
    try { source = await PDFDocument.load(attachment.bytes); }
    catch { throw new Error(`Could not read ${attachment.name}. Choose a readable PDF without password protection.`); }
    if (!source.getPageCount()) throw new Error(`${attachment.name} has no pages.`);
    const contents = coverPages[Math.floor(index / perContentsPage)];
    const y = 611 - (index % perContentsPage) * 22;
    contents.drawText(fit(attachment.name, 446, 11), { x: 54, y, size: 11, font: regular, color });
    contents.drawText(String(packet.getPageCount() + 1), { x: 528, y, size: 11, font: bold, color });
    for (const page of await packet.copyPages(source, source.getPageIndices())) packet.addPage(page);
  }
  packet.setTitle(`${projectName} - Operations and Maintenance Manual`);
  packet.setAuthor("Fortified Doorworks");
  return packet.save();
}
