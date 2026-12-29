import workerUrl from 'worker:../../../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs';

let lib: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;
const pdfjs = () => (lib ||= import('pdfjs-dist/legacy/build/pdf.mjs').then((p) => { p.GlobalWorkerOptions.workerSrc = workerUrl; return p; }, (e) => { lib = null; throw e; }));
export interface Pdf { pages: number; ratio: number; draw: (page: number, canvas: HTMLCanvasElement, width: number) => Promise<void>; close: () => void }
export async function openPdf(url: string): Promise<Pdf> {
  const p = await pdfjs(); const at = (d: string) => `${location.origin}/pdfjs/${d}/`;
  const task = p.getDocument({ url: new URL(url, location.href).href, cMapUrl: at('cmaps'), standardFontDataUrl: at('standard_fonts'), wasmUrl: at('wasm'), iccUrl: at('iccs'), enableXfa: false, verbosity: 0 });
  task.onPassword = () => { task.destroy(); };
  let doc: Awaited<typeof task.promise>; try { doc = await task.promise; } catch (e: any) { throw new Error(e?.name === 'InvalidPDFException' ? 'This file is damaged or is not a PDF.' : 'This PDF is locked or could not be read here. Try opening it in Reader.'); }
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  return { pages: doc.numPages, ratio: first.height / first.width, close: () => { task.destroy(); },
    async draw(n, canvas, width) { const page = await doc.getPage(n); const one = page.getViewport({ scale: 1 }); const vp = page.getViewport({ scale: (width / one.width) * Math.min(2, devicePixelRatio || 1) }); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height); await page.render({ canvas, viewport: vp }).promise; } };
}
