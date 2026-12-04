// Mobile browsers and Android WebView do not consistently embed PDFs in iframes.
// This renderer uses the app-bundled PDF.js only; no PDF or signed URL goes to a viewer service.
import { getDocument, GlobalWorkerOptions } from './vendor/pdf.min.mjs';

GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_CANVAS_PIXELS = 2_000_000;

export async function mountPdfPreview(area, { url, size, tr, signal }){
  if(signal.aborted) return;
  if(Number(size) > MAX_FILE_BYTES) throw new Error('PDF exceeds preview limit');

  const doc = getDocument({
    url, withCredentials: false, isEvalSupported: false, useWasm: false,
    disableAutoFetch: true, disableStream: true, maxImageSize: MAX_CANVAS_PIXELS,
  });
  let renderTask;
  let destroyed = false;
  const destroy = () => {
    if(destroyed) return;
    destroyed = true;
    renderTask?.cancel();
    void doc.destroy().catch(() => {});
  };
  signal.addEventListener('abort', destroy, { once: true });
  doc.onProgress = ({ loaded, total }) => {
    if(Math.max(loaded || 0, total || 0) > MAX_FILE_BYTES) destroy();
  };

  try{
    const pdf = await doc.promise;
    if(signal.aborted) return;
    const viewer = document.createElement('div');
    viewer.className = 'tb-doc-pdf';
    const controls = document.createElement('div');
    controls.className = 'tb-doc-pdf-controls';
    const status = document.createElement('output');
    status.setAttribute('aria-live','polite');
    const previous = createButton('‹', tr('documents.preview.previous'));
    const next = createButton('›', tr('documents.preview.next'));
    const scroll = document.createElement('div');
    scroll.className = 'tb-doc-pdf-page';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role','img');
    scroll.append(canvas);
    controls.append(previous, status, next);
    viewer.append(controls, scroll);
    area.replaceChildren(viewer);

    const showError = () => {
      if(!signal.aborted){
        const error = document.createElement('p');
        error.className = 'tb-doc-preview-status';
        error.setAttribute('role','status');
        error.textContent = tr('documents.preview.unavailable');
        area.replaceChildren(error);
      }
      destroy();
    };

    let activePage = 1;
    let busy = false;
    async function showPage(number){
      if(busy || signal.aborted || number < 1 || number > pdf.numPages) return;
      busy = previous.disabled = next.disabled = true;
      let page;
      try{
        page = await pdf.getPage(number);
        if(signal.aborted) return;
        const base = page.getViewport({ scale: 1 });
        const sensibleWidth = Math.max(1, scroll.clientWidth);
        const scale = Math.min(2, sensibleWidth * Math.min(2, window.devicePixelRatio || 1) / base.width,
          Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height)), 4096 / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        renderTask = page.render({ canvas, viewport, annotationMode: 0 });
        await renderTask.promise;
        if(signal.aborted) return;
        activePage = number;
        status.textContent = `${number} / ${pdf.numPages}`;
        canvas.setAttribute('aria-label', status.textContent);
        scroll.scrollTop = 0;
        previous.disabled = number === 1;
        next.disabled = number === pdf.numPages;
      }catch(_){
        showError();
      }finally {
        page?.cleanup();
        renderTask = null;
        busy = false;
      }
    }
    previous.onclick = () => showPage(activePage - 1);
    next.onclick = () => showPage(activePage + 1);
    await showPage(1);
  }catch(e){
    destroy();
    throw e;
  }
}

function createButton(text, label){
  const button = document.createElement('button');
  button.className = 'btn';
  button.type = 'button';
  button.textContent = text;
  button.setAttribute('aria-label', label);
  return button;
}
