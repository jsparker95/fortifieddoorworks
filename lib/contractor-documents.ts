import { eligible, str } from "./production";
import type { Row } from "./types";

export type CloseoutLetter = {
  recipient: string;
  issueDate: string;
  warrantyStart: string;
  signedBy: string;
  warranty: string;
  operations: string;
};

export const emptyCloseoutLetter: CloseoutLetter = {
  recipient: "",
  issueDate: "",
  warrantyStart: "",
  signedBy: "",
  warranty: "",
  operations: "",
};

export function roughOpeningRows(openings: readonly Row[]) {
  return openings.filter((row) => eligible(row) && !row.omitFromRoughOpening)
    .sort((a, b) => str(a.name).localeCompare(str(b.name), undefined, { numeric: true }));
}

export function roughOpeningInches(value: unknown): number | null {
  const text = str(value).trim();
  if (!/^\d+(\.\d{1,4})?$/.test(text)) return null;
  const inches = Number(text);
  return Number.isFinite(inches) && inches > 0 ? inches : null;
}

export function incompleteRoughOpenings(openings: readonly Row[]) {
  return openings.filter((row) => roughOpeningInches(row.roughOpeningWidth) === null ||
    roughOpeningInches(row.roughOpeningHeight) === null);
}

export function canIssueCloseoutLetter(letter: CloseoutLetter, contractor?: string) {
  return Boolean((letter.recipient.trim() || contractor?.trim()) && letter.issueDate &&
    letter.signedBy.trim() && letter.warranty.trim() && letter.operations.trim());
}
