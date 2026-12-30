(function () {
  'use strict';

  var pdfUrl = new URL('pdf-text.mjs', document.currentScript.src).href;
  var textLimit = 60000;

  async function readFile(file) {
    var ext = (file.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
    if (!['.pdf', '.docx', '.md'].includes(ext)) throw new Error('Pilih file PDF, Word (.docx), atau Markdown (.md).');
    var maxMb = ext === '.md' ? 1 : 8;
    if (file.size > maxMb * 1024 * 1024) throw new Error('File melebihi ' + maxMb + ' MB. Pilih file yang lebih kecil atau tempel bagian aturan.');
    var bytes = await file.arrayBuffer();
    if (ext === '.pdf') {
      var pdf;
      try { pdf = await import(pdfUrl); }
      catch (err) { throw new Error('Pembaca PDF gagal dimuat. Coba lagi atau tempel teks pedoman.'); }
      return pdf.readPdf(bytes);
    }
    if (ext === '.docx') return { text: await window.DocxImport.read(bytes) };
    var text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (err) { throw new Error('Markdown harus memakai UTF-8. Simpan ulang atau tempel teksnya di bawah.'); }
    return { text: text.replace(/\r\n?/g, '\n') };
  }

  function mount(onChange) {
    var fileInput = document.getElementById('tplGuideFile');
    var preview = document.getElementById('tplRawText');
    var status = document.getElementById('tplImportStatus');
    var revision = 0, reading = false, sourceName = '';

    fileInput.onchange = async function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      var request = ++revision;
      reading = true;
      onChange();
      status.textContent = 'Membaca ' + file.name + ' di perangkat ini...';
      try {
        var result = await readFile(file);
        if (request !== revision) return;
        var text = result.text.trim();
        if (!text) throw new Error('Tidak ada teks di berkas ini. Coba berkas lain atau tempel teks pedoman.');
        if (preview.value.trim() && !window.confirm('Ganti teks pedoman yang ada dengan isi berkas ini?')) {
          status.textContent = 'Teks sebelumnya dipertahankan.';
          return;
        }
        preview.value = text;
        sourceName = file.name;
        status.textContent = 'Teks dari ' + file.name + ' siap diperiksa. Belum dikirim ke AI.' +
          (result.emptyPages ? ' ' + result.emptyPages + ' halaman tidak menghasilkan teks; periksa PDF asli.' : '') +
          (text.length > textLimit ? ' Sisakan bagian aturan hingga maksimal 60.000 karakter.' : '');
      } catch (err) {
        if (request === revision) status.textContent = err.message || 'Berkas tidak dapat dibaca. Coba tempel teks pedoman.';
      } finally {
        if (request === revision) {
          reading = false;
          fileInput.value = '';
        }
      }
    };

    preview.oninput = function () {
      revision++;
      reading = false;
      fileInput.value = '';
      if (!preview.value.trim()) sourceName = '';
      status.textContent = '';
      onChange();
    };

    return {
      getInput: function () {
        if (reading) throw new Error('Tunggu sampai berkas selesai dibaca, lalu periksa teksnya.');
        var text = preview.value.trim();
        if (!text) throw new Error('Pilih berkas atau tempel teks pedoman terlebih dahulu.');
        if (text.length > textLimit) throw new Error('Teks melebihi 60.000 karakter. Sisakan bagian aturan yang relevan.');
        return { text: text, nama: sourceName };
      },
      reset: function () {
        revision++;
        reading = false;
        sourceName = '';
        fileInput.value = '';
        preview.value = '';
        status.textContent = '';
        onChange();
      }
    };
  }

  window.GuidelineImport = { mount: mount };
})();
