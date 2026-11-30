/** Page counts are extractor observations, not OCR recognition. Unknown counts
 * stay unknown; an explicitly zero count must never become the total. */
export function incompletePageExtraction(pageCount?: number | null, extractedPageCount?: number | null): boolean {
  return typeof pageCount === 'number' && Number.isInteger(pageCount) && pageCount > 0
    && typeof extractedPageCount === 'number' && Number.isInteger(extractedPageCount)
    && extractedPageCount >= 0 && extractedPageCount < pageCount;
}
export function extractionNeedsOcr(content: string, pageCount?: number | null, extractedPageCount?: number | null): boolean {
  return incompletePageExtraction(pageCount, extractedPageCount)
    || (/\[Page\s+\d+\]/i.test(content) && !content.replace(/\[Page\s+\d+\]/gi, '').trim());
}
export const INCOMPLETE_EXTRACTION_MESSAGE = 'Some or all pages produced no readable text. Check for scanned or blank pages and provide a text-searchable copy before indexing.';

/** Deduplicate pages by observed number; missing pages never count as text. */
export function formatExtractedPdfPages(input: readonly unknown[], pageCount?: number): {content: string; extractedPageCount: number} {
  const pages = new Map<number, string>();
  for (const item of input) {
    const page = item as {num?: number; text?: unknown} | null;
    if (!page || typeof page.num !== 'number' || !Number.isInteger(page.num) || page.num < 1 || (pageCount !== undefined && page.num > pageCount)) continue;
    const text = typeof page.text === 'string' ? page.text : '';
    if (!pages.has(page.num) || !pages.get(page.num)!.trim()) pages.set(page.num, text);
  }
  return {extractedPageCount: [...pages.values()].filter(text => text.trim()).length,
    content: [...pages].sort((a,b) => a[0]-b[0]).map(([num, text]) => `[Page ${num}]\n${text}`).join('\n\n')};
}
