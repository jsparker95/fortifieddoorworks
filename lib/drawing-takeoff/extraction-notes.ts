/** Retire obsolete hand-assignment prompts without hiding source coverage loss.
 * Historical native warnings can contain both kinds of information. */
export function keepExtractionNote(note:string){
 const handing=/\b(?:handing|handed|swing hands?|doorway hands?)\b/i.test(note);
 const coverage=/\b(?:budget|coverage|skipped|decode|decoding|render|rendering|parse|parsing|codec|failed|failure|unsupported|incomplete|exceed\w*)\b|\bcould not\b|\bcannot\b/i.test(note);
 return !handing||coverage;
}
