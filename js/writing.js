(function () {
  'use strict';

  var MAX_FILE_BYTES = 1000000;
  var MAX_DOCX_BYTES = 5000000;
  var MAX_TEXT_LENGTH = 250000;
  var references = ['Daftar Pustaka', 'Cantumkan hanya sumber yang benar-benar dirujuk dan dapat diverifikasi.'];
  var templates = [
    { name: 'Laporan Praktikum', sections: [
      ['Tujuan', 'Apa yang ingin diukur, diamati, atau diuji?'],
      ['Dasar Teori', 'Jelaskan konsep dan prinsip yang relevan dengan percobaan.'],
      ['Alat dan Bahan', 'Catat alat, bahan, dan satuan yang relevan.'],
      ['Prosedur', 'Tuliskan langkah yang benar-benar dilakukan dan kondisi percobaannya.'],
      ['Hasil Pengamatan', 'Sajikan data asli dalam tabel atau grafik. Tandai data yang belum ada.'],
      ['Pembahasan', 'Jelaskan pola, penyimpangan, dan keterbatasan berdasarkan data.'],
      ['Kesimpulan', 'Jawab tujuan praktikum berdasarkan hasil yang tersedia.'], references
    ] },
    { name: 'Skripsi', sections: [
      ['Abstrak', 'Ringkas tujuan, metode, hasil utama, dan kesimpulan setelah temuan tersedia.'],
      ['BAB I. Pendahuluan', 'Uraikan latar belakang, rumusan masalah, tujuan, dan manfaat penelitian.'],
      ['BAB II. Tinjauan Pustaka', 'Susun landasan teori dan hubungkan penelitian terdahulu dengan topik Anda.'],
      ['BAB III. Metode Penelitian', 'Jelaskan desain, sumber data, prosedur, dan teknik analisis.'],
      ['BAB IV. Hasil dan Pembahasan', 'Sajikan temuan, tafsirkan, dan bandingkan dengan pustaka relevan.'],
      ['BAB V. Kesimpulan dan Saran', 'Jawab rumusan masalah dan beri saran yang didukung temuan.'], references
    ] },
    { name: 'Artikel Jurnal', sections: [
      ['Abstrak', 'Ringkas konteks, tujuan, metode, hasil, dan kesimpulan. Ikuti batas kata jurnal tujuan.'],
      ['Kata Kunci', 'Pilih istilah yang memudahkan pembaca menemukan artikel.'],
      ['Pendahuluan', 'Jelaskan masalah, celah penelitian, dan tujuan artikel.'],
      ['Metode', 'Berikan detail yang cukup untuk menilai atau mengulang prosedur.'],
      ['Hasil', 'Laporkan temuan utama tanpa menambah angka yang tidak ada di data.'],
      ['Pembahasan', 'Jelaskan makna temuan, kaitannya dengan studi sebelumnya, dan keterbatasannya.'],
      ['Kesimpulan', 'Ringkas jawaban terhadap tujuan dan implikasi yang didukung data.'], references
    ] },
    { name: 'Tesis', sections: [
      ['Abstrak', 'Ringkas celah penelitian, pendekatan, temuan utama, dan kontribusi.'],
      ['BAB I. Pendahuluan', 'Definisikan masalah, celah penelitian, tujuan, dan kontribusi yang diajukan.'],
      ['BAB II. Tinjauan Pustaka dan Kerangka Teoretis', 'Sintesis literatur dan jelaskan kerangka analisis serta asumsi.'],
      ['BAB III. Metodologi Penelitian', 'Justifikasi pilihan metode dan jelaskan data, validasi, serta etika bila relevan.'],
      ['BAB IV. Hasil dan Pembahasan', 'Jawab pertanyaan riset dan bedakan temuan, interpretasi, serta keterbatasan.'],
      ['BAB V. Kesimpulan dan Implikasi', 'Rangkum kontribusi, implikasi, keterbatasan, dan arah studi lanjutan.'], references
    ] }
  ];

  function outline(template) {
    return '# [Judul ' + template.name + ']\n\n' + template.sections.map(function (section) {
      return '## ' + section[0];
    }).join('\n\n\n') + '\n\n';
  }

  function validateText(text) {
    if (!text.trim()) throw new Error('Masukkan naskah terlebih dahulu.');
    if (text.length > MAX_TEXT_LENGTH) throw new Error('Naskah melebihi 250.000 karakter.');
    if (text.indexOf('\0') !== -1) throw new Error('File ini bukan teks biasa.');
    return text;
  }

  async function readFile(file) {
    var isDocx = /\.docx$/i.test(file.name);
    if (!isDocx && !/\.(md|txt)$/i.test(file.name)) throw new Error('Pilih file .docx, .txt, atau .md.');
    var limit = isDocx ? MAX_DOCX_BYTES : MAX_FILE_BYTES;
    if (file.size > limit) throw new Error('Ukuran file melebihi ' + (isDocx ? '5 MB.' : '1 MB.'));
    var bytes = await file.arrayBuffer();
    if (isDocx) return validateText(await window.DocxImport.read(bytes));
    var text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (err) { throw new Error('Teks tidak bisa dibaca. Simpan file sebagai UTF-8 atau tempel teksnya langsung.'); }
    return validateText(text.replace(/\r\n?/g, '\n'));
  }

  function mount(openEditor) {
    var get = document.getElementById.bind(document);
    var types = get('writingTypes'), preview = get('writingPreview'), guide = get('writingGuideList');
    var fileInput = get('writingImportFile'), imported = get('writingImportText');
    var status = get('writingImportStatus'), importButton = get('btnWritingImport');
    var fileRequest = 0, reading = false;

    function select(template, selected) {
      buttons.forEach(function (button) { button.setAttribute('aria-pressed', String(button === selected)); });
      preview.value = outline(template);
      get('writingPreviewLabel').textContent = 'Pratinjau kerangka: ' + template.name;
      guide.textContent = '';
      template.sections.forEach(function (section) {
        var heading = document.createElement('dt'), hint = document.createElement('dd');
        heading.textContent = section[0];
        hint.textContent = section[1];
        guide.append(heading, hint);
      });
    }

    var buttons = templates.map(function (template) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn writing-type';
      button.textContent = template.name;
      button.onclick = function () { select(template, button); };
      types.append(button);
      return button;
    });

    function updateImportButton() {
      importButton.disabled = reading || !imported.value.trim();
    }

    function resetImport() {
      fileRequest++;
      reading = false;
      fileInput.value = imported.value = status.textContent = '';
      updateImportButton();
    }

    imported.oninput = function () {
      fileRequest++;
      reading = false;
      status.textContent = '';
      updateImportButton();
    };
    fileInput.onchange = async function () {
      var file = fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      if (imported.value.trim() && !window.confirm('Ganti teks pratinjau dengan isi file? Draf di editor tidak berubah.')) return;
      var currentRequest = ++fileRequest;
      reading = true;
      status.textContent = 'Membaca file…';
      updateImportButton();
      try {
        var text = await readFile(file);
        if (currentRequest !== fileRequest) return;
        imported.value = text;
        status.textContent = /\.docx$/i.test(file.name)
          ? 'Teks Word terbaca. Periksa struktur dan isi; gambar serta tata letak asli tidak disalin.'
          : 'File terbaca. Periksa isinya sebelum dibuka di editor.';
      } catch (err) {
        if (currentRequest === fileRequest) status.textContent = err.message || 'File tidak dapat dibaca.';
      } finally {
        if (currentRequest === fileRequest) {
          reading = false;
          updateImportButton();
        }
      }
    };
    importButton.onclick = function () {
      var text;
      try { text = validateText(imported.value); }
      catch (err) { status.textContent = err.message; return; }
      if (openEditor(text)) resetImport();
    };
    get('btnWritingTemplate').onclick = function () { openEditor(preview.value); };

    function reset() {
      resetImport();
      select(templates[0], buttons[0]);
      get('writingGuide').open = false;
    }

    reset();
    return { reset: reset };
  }

  window.WritingWorkspace = { mount: mount };
})();
