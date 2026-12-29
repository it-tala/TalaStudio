// The shop drawing on the screen of the tablet: works without internet and can be made larger.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/** Files that are loaded only when a drawing opens; the page keeps them for use without internet. */
export const files = [workerUrl];
export const engine = () => import('pdfjs-dist/legacy/build/pdf.mjs');

export async function showPdf(box: HTMLElement, blob: Blob) {
  const pdfjs = await engine();
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
  let zoom = 1, turn = 0;
  const draw = async () => {
    const mine = ++turn, width = box.clientWidth, pages: HTMLCanvasElement[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), one = page.getViewport({ scale: 1 }), dpr = Math.min(devicePixelRatio || 1, 2);
      // a canvas over about 16 million points stays empty on small tablets
      const scale = Math.min((width / one.width) * zoom * dpr, Math.sqrt(16e6 / (one.width * one.height))), v = page.getViewport({ scale }), c = document.createElement('canvas');
      c.width = v.width; c.height = v.height; c.style.width = `${width * zoom}px`; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Page ${n} of ${doc.numPages}`);
      await page.render({ canvas: c, viewport: v }).promise;
      if (mine !== turn) return;
      pages.push(c);
      if (n === 1) box.replaceChildren(c); else box.append(c);
    }
  };
  await draw();
  return (by: number) => { zoom = Math.min(4, Math.max(1, zoom * by)); void draw(); };
}
