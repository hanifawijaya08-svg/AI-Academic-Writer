import { getDocument, GlobalWorkerOptions } from './vendor/pdfjs-6.5.438/pdf.min.mjs';

GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs-6.5.438/pdf.worker.min.mjs', import.meta.url).href;

class PdfImportLimitError extends Error {}

function pageText(items) {
  let text = '';
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    text += item.str;
    if (item.hasEOL) text += '\n';
  }
  return text.trim();
}

export async function readPdf(bytes) {
  const loading = getDocument({ data: new Uint8Array(bytes), useWasm: false, enableXfa: false });
  const pages = [];
  let emptyPages = 0, total = 0;
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 150) throw new PdfImportLimitError('PDF melebihi 150 halaman. Pilih berkas yang hanya memuat bagian pedoman.');
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const text = pageText((await page.getTextContent()).items);
      page.cleanup();
      if (!/\p{L}/u.test(text)) { emptyPages++; continue; }
      total += text.length;
      if (total > 250000) throw new PdfImportLimitError('PDF berisi terlalu banyak teks. Gunakan PDF yang lebih pendek atau tempel bagian aturan.');
      pages.push('[Halaman ' + number + ']\n' + text);
    }
  } catch (err) {
    if (err.name === 'PasswordException') throw new Error('PDF dilindungi sandi. Gunakan salinan yang tidak terkunci atau tempel teksnya.');
    if (err instanceof PdfImportLimitError) throw err;
    throw new Error('PDF tidak dapat dibaca. Pastikan file tidak rusak atau tempel teks pedoman.');
  } finally {
    await loading.destroy();
  }
  if (!pages.length) throw new Error('Teks tidak terdeteksi. Jika ini PDF hasil scan, gunakan hasil OCR atau tempel teks pedoman.');
  return { text: pages.join('\n\n'), emptyPages };
}
