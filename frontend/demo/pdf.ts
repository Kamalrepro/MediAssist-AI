// PDF reading in the browser with PDF.js: renders the first pages to JPEG images (for the vision model and the
// preview) and extracts any text layer (passed to the model as an untrusted hint, like OCR text in the full app).
import * as pdfjs from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = "./pdf.worker.min.js"; // the page's own file: workers must be same-origin

export const MAX_PAGES = 3;

export interface PdfRead { pages: Blob[]; text: string; pageCount: number; preview: string; truncated: boolean }

function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("render failed"))), "image/jpeg", quality));
}

export async function readPdf(data: ArrayBuffer): Promise<PdfRead> {
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, enableXfa: false }).promise;
  } catch (e) {
    const name = (e as { name?: string }).name;
    throw new Error(name === "PasswordException" ? "Password-protected PDFs are not supported." : "The PDF could not be read.");
  }
  if (doc.numPages > 20) throw new Error("PDFs longer than 20 pages are not supported.");
  const pages: Blob[] = [];
  let text = "", preview = "";
  const n = Math.min(doc.numPages, MAX_PAGES);
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 1600 / Math.max(base.width, base.height));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    pages.push(await canvasToJpeg(canvas));
    if (i === 1) preview = canvas.toDataURL("image/jpeg", 0.7);
    const content = await page.getTextContent();
    text += content.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
  }
  await doc.destroy();
  return { pages, text: text.slice(0, 6000), pageCount: doc.numPages, preview, truncated: doc.numPages > MAX_PAGES };
}
