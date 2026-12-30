import type { Cell } from '../lib/bank/types';

/** Statements are well under a megabyte; anything huge is the wrong file. */
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Text of a PDF with its position on the page. Runs entirely in the browser: the file is not sent anywhere.
 * pdf.js is large, so it is downloaded only when the first statement is opened.
 */
export async function readPdf(file: File): Promise<Cell[]> {
  if (file.size > MAX_BYTES) throw new Error('Файл слишком большой для выписки.');
  let pdfjs: typeof import('pdfjs-dist/legacy/build/pdf.mjs');
  try {
    const [lib, worker] = await Promise.all([
      // The legacy build also runs in older phone browsers.
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs = lib;
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  } catch {
    throw new Error('Не удалось загрузить модуль чтения PDF. Проверьте интернет и обновите страницу.');
  }

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const pdf = await task.promise;
    const cells: Cell[] = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      const { items } = await (await pdf.getPage(page)).getTextContent();
      for (const i of items) {
        if ('str' in i && i.str.trim()) cells.push({ page, x: i.transform[4], y: i.transform[5], w: i.width, text: i.str });
      }
    }
    return cells;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'PasswordException') throw new Error('PDF защищён паролем. Скачайте выписку без пароля.');
    if (name === 'InvalidPDFException') throw new Error('Это не PDF или файл повреждён.');
    throw e;
  } finally {
    void task.destroy();
  }
}
