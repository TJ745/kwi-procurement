import "server-only";

/** Page count from the page tree of a PDF that react-pdf wrote. */
export function pdfPageCount(pdf: Buffer) {
  const match = /\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/.exec(pdf.toString("latin1"));
  return match ? Number(match[1]) : 1;
}

/**
 * Renders a document with its signature boxes pinned to the bottom of the page;
 * if that runs past one page, renders it again with the boxes directly under
 * the content. Pinning never changes whether a document fits on one page.
 */
export async function renderWithPinnedSignatures(render: (pinSignatures: boolean) => Promise<Buffer>) {
  const pinned = await render(true);
  return pdfPageCount(pinned) > 1 ? render(false) : pinned;
}
