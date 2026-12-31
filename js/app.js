/**
 * app.js — Pengendali SPA 0ms AI Academic Workspace (gas-pro-api + gas-instant-ux-pro).
 * Nol google.script.run · SWR localStorage · Optimistic UI · Anti-XSS Markdown + Kimia · Mode Demo.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var STATE = {
    me: null, config: null, ai: [], pustaka: [], templates: [], lab: [], gap: [], bimbingan: [], users: [], rahasia: {},
    feedback: { total: 0, rataRating: 0, sangatBerminat: 0, berminat: 0, rows: [] },
    demoRole: 'MEMBER', demoTemplatesInitialized: false, fbRating: 0,
    lastOutput: '', lastLabResult: null, lastSelStart: 0, lastSelEnd: 0, busy: false, aiWidget: null
  };

  var TEMPLATE_TYPES = ['Laporan Praktikum', 'Skripsi', 'Artikel Jurnal', 'Tesis'];
  var demoTemplateSequence = 3;

  function tplProfile(row) {
    try {
      var profile = JSON.parse(row.Profil_Aturan_JSON || '{}');
      return profile && typeof profile === 'object' && !Array.isArray(profile) ? profile : null;
    } catch (err) { return null; }
  }

  function tplKind(row) {
    var kind = (tplProfile(row) || {}).jenis_dokumen;
    return TEMPLATE_TYPES.includes(kind) ? kind : '';
  }

  function tplOwner(row) { return String(row.Pemilik_Email || '').trim().toLowerCase() || 'tim'; }

  function activeForKind(rows, kind) {
    if (!TEMPLATE_TYPES.includes(kind)) return null;
    var owner = tplOwner({ Pemilik_Email: STATE.me && STATE.me.email });
    var active = rows.filter(function (row) { return row.Aktif === 'Ya' && tplKind(row) === kind; });
    var personal = active.filter(function (row) { return tplOwner(row) === owner; });
    var candidates = personal.length ? personal : active.filter(function (row) { return tplOwner(row) === 'tim'; });
    return candidates.length === 1 ? candidates[0] : null;
  }

  function workspaceTemplate() {
    var type = $('selDocType').value;
    var aliases = { 'Skripsi (S1)': 'Skripsi', 'Tesis (S2)': 'Tesis', 'Jurnal Ilmiah': 'Artikel Jurnal' };
    return activeForKind(STATE.templates, aliases[type] || type);
  }

  function renderAuditTarget() {
    var kind = $('tplAuditJenis').value;
    var active = activeForKind(STATE.templates, kind);
    $('tplAuditTarget').textContent = 'Sumber naskah: editor Workspace. ' + (active ? 'Template audit: ' + active.Nama_Template + '.' :
      (kind ? 'Belum ada template aktif yang dapat dipakai untuk ' + kind + '.' : 'Pilih jenis tulisan untuk melihat template yang dipakai.'));
  }

  function renderWorkspaceTemplate() {
    var active = workspaceTemplate();
    $('activeTplBadge').textContent = active ? ('Template: ' + active.Nama_Template) : 'Template: Bawaan';
  }

  /* ==================== TOAST, THEME & PERF ==================== */
  var _toastTimer = null;
  function toast(msg, kind) {
    var t = $('toast');
    t.textContent = String(msg || '');
    t.className = 'toast show ' + (kind || '');
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  function updatePerfBadge() {
    var p = API.Perf.last();
    if (!p) return;
    $('perfBadge').textContent = p.action + ' · ' + (p.cached ? '0 ms (cache)' : (p.total + ' ms (srv ' + p.server + ' ms)'));
  }

  function initTheme() {
    var saved = localStorage.getItem('acw:theme') || 'light';
    document.documentElement.setAttribute('data-theme', saved);
    $('btnTheme').onclick = function () {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', cur);
      try { localStorage.setItem('acw:theme', cur); } catch (e) { }
    };
  }

  /* ==================== RENDERER MARKDOWN + KIMIA (ANTI-XSS) ==================== */
  function renderInline(line) {
    var s = esc(line);
    s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/\*([^*]+)\*/g, '<i>$1</i>');
    s = s.replace(/`([^`]+)`/g, '<code class="tag-mono">$1</code>');
    s = s.replace(/([A-Za-z\)])_([0-9n]+)/g, '$1<sub>$2</sub>');
    s = s.replace(/([A-Za-z0-9\)])\^([0-9+\-]+)/g, '$1<sup>$2</sup>');
    s = s.replace(/\[(BUTUH REFERENSI:[^\]]+|CEK:[^\]]+|VERIFIKASI[^\]]+|DATA[^\]]+|LENGKAPI[^\]]+)\]/g, '<span class="warn-tag">[$1]</span>');
    return s;
  }

  function renderMd(md) {
    var lines = String(md || '').split(/\r?\n/), out = [], inUl = false;
    for (var index = 0; index < lines.length; index++) {
      var t = lines[index].trim();
      if (!t) { if (inUl) { out.push('</ul>'); inUl = false; } continue; }
      if (/^[-*]\s+/.test(t)) {
        if (!inUl) { out.push('<ul>'); inUl = true; }
        out.push('<li>' + renderInline(t.replace(/^[-*]\s+/, '')) + '</li>');
        continue;
      }
      if (inUl) { out.push('</ul>'); inUl = false; }
      var table = window.DocxExport.readMarkdownTable(lines, index);
      if (table) {
        out.push('<div class="paper-tbl-wrap"><table class="science-md-table" style="--table-columns:' + table.headers.length + '"><thead><tr>' +
          table.headers.map(function (cell) { return '<th scope="col">' + renderInline(cell) + '</th>'; }).join('') +
          '</tr></thead><tbody>' + table.rows.map(function (row) {
            return '<tr>' + row.map(function (cell) { return '<td>' + renderInline(cell) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody></table></div>');
        index = table.next - 1;
        continue;
      }
      if (/^###\s+/.test(t)) out.push('<h3>' + renderInline(t.replace(/^###\s+/, '')) + '</h3>');
      else if (/^##\s+/.test(t)) out.push('<h2>' + renderInline(t.replace(/^##\s+/, '')) + '</h2>');
      else if (/^#\s+/.test(t)) out.push('<h1>' + renderInline(t.replace(/^#\s+/, '')) + '</h1>');
      else if (/^>\s+/.test(t)) out.push('<blockquote style="border-left:3px solid var(--amber);padding:4px 10px;background:var(--amber-soft);color:var(--amber-ink);margin:6px 0;font-size:12px">' + renderInline(t.replace(/^>\s+/, '')) + '</blockquote>');
      else out.push('<p>' + renderInline(t) + '</p>');
    }
    if (inUl) out.push('</ul>');
    return out.join('');
  }

  async function runBusy(btn, fn) {
    if (STATE.busy) { toast('Tunggu proses sebelumnya selesai.', 'warn'); return; }
    STATE.busy = true;
    var orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Memproses...'; }
    try { return await fn(); }
    finally {
      STATE.busy = false;
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
      updatePerfBadge();
    }
  }

  /* ==================== MODE DEMO LOKAL (TANPA BACKEND) ==================== */
  window.DemoApi = function (action, d, opts) {
    var wrapSesudah = function (res) {
      if (res && res.success && opts && Array.isArray(opts.sesudah) && opts.sesudah.length) {
        res.sesudah = opts.sesudah.map(function (q) {
          var a = Array.isArray(q) ? q[0] : q.action;
          return window.DemoApi(a, Array.isArray(q) ? (q[1] || {}) : (q.data || {}));
        });
      }
      return res;
    };
    var demoRefs = STATE.pustaka.length ? STATE.pustaka : [
      { ID_Ref: 'REF-001', CiteKey: 'Sari2024', DOI: '10.1016/j.ijc.2024.108123', Judul: 'Sintesis Katalis Fe2O3/SiO2 untuk Degradasi Fotokatalitik Metilen Biru', Penulis: 'Sari, D., & Pratama, R.', Tahun: '2024', Jurnal_Penerbit: 'Indonesian Journal of Chemistry', Volume_Issue_Hal: 'Vol. 24(1) pp. 45-58', Status_Verifikasi: 'CrossRef', Tag: 'Kimia-Lab, Katalis', Ringkasan: 'Optimum pada pH 5 dengan efisiensi degradasi 91,85 ± 0,74%.' },
      { ID_Ref: 'REF-002', CiteKey: 'Pratama2023', DOI: '10.1021/acs.iecr.2023.8841', Judul: 'Effect of Acidic Media on Methylene Blue Adsorption Kinetics', Penulis: 'Pratama, R., & Nugroho, A.', Tahun: '2023', Jurnal_Penerbit: 'Ind. Eng. Chem. Res.', Volume_Issue_Hal: 'Vol. 62(4) pp. 1120-1131', Status_Verifikasi: 'OpenAlex', Tag: 'Adsorpsi, Kinetika', Ringkasan: 'Menunjukkan penurunan adsorpsi pada pH < 4 akibat tolakan elektrostatik.' },
      { ID_Ref: 'REF-003', CiteKey: 'Rahmawati2025', DOI: '10.1016/j.jece.2025.112904', Judul: 'Five-Cycle Reusability of Hematite-Silica Nanocomposites in Real Textile Effluent', Penulis: 'Rahmawati, N., Hidayat, T., & Wijaya, H.', Tahun: '2025', Jurnal_Penerbit: 'Journal of Environmental Chemical Engineering', Volume_Issue_Hal: 'Vol. 13(2) pp. 112904', Status_Verifikasi: 'CrossRef', Tag: 'Reusability, Limbah', Ringkasan: 'Efisiensi bertahan >82% hingga siklus ke-5 setelah regenerasi termal.' },
      { ID_Ref: 'REF-004', CiteKey: 'Kurniawan2024', DOI: '10.1016/j.apcatb.2024.123456', Judul: 'FTIR and XRD Structural Characterization of Calcined Fe2O3/SiO2 Photocatalysts', Penulis: 'Kurniawan, A., & Dewi, S. P.', Tahun: '2024', Jurnal_Penerbit: 'Applied Catalysis B: Environmental', Volume_Issue_Hal: 'Vol. 342 pp. 123456', Status_Verifikasi: 'OpenAlex', Tag: 'FTIR, XRD', Ringkasan: 'Puncak Fe-O di 540 cm^-1 dan Si-O-Si di 1080 cm^-1 menandakan keberhasilan impregnasi.' },
      { ID_Ref: 'REF-005', CiteKey: 'Sugiyono2022', DOI: '', Judul: 'Metode Penelitian Kuantitatif, Kualitatif, dan R&D (Edisi Revisi)', Penulis: 'Sugiyono', Tahun: '2022', Jurnal_Penerbit: 'Penerbit Alfabeta Bandung', Volume_Issue_Hal: 'ISBN 978-602-289-533-6', Status_Verifikasi: 'Manual', Tag: 'Buku, Metodologi', Ringkasan: 'Referensi buku metodologi rancangan eksperimen dan analisis One-Way ANOVA.' }
    ];
    var demoTpls = STATE.demoTemplatesInitialized ? STATE.templates : [
      { ID_Template: 'TPL-001', Nama_Template: 'Pedoman Skripsi Sains / Kimia (Standar)', Rumpun_Ilmu: 'Sains/Kimia-Lab', Gaya_Sitasi: 'ACS', Font: 'Times New Roman', Ukuran_Font: '12', Spasi: '1.5', Margin_Cm: '4-3-4-3', Batas_Abstrak_Kata: '250', Aktif: 'Ya', Profil_Aturan_JSON: '{"nama_template":"Pedoman Skripsi Kimia","jenis_dokumen":"Skripsi","aturan_sitasi":{"gaya":"ACS","min_jumlah_referensi":20,"persen_5_tahun":80}}' },
      { ID_Template: 'TPL-002', Nama_Template: 'Standar Skripsi & Tesis Umum (APA 7th)', Rumpun_Ilmu: 'Umum', Gaya_Sitasi: 'APA 7th', Font: 'Times New Roman', Ukuran_Font: '12', Spasi: '1.5', Margin_Cm: '4-3-4-3', Batas_Abstrak_Kata: '250', Aktif: 'Tidak', Profil_Aturan_JSON: '{"nama_template":"Standar Umum APA 7th","aturan_sitasi":{"gaya":"APA 7th","min_jumlah_referensi":15}}' },
      { ID_Template: 'TPL-003', Nama_Template: 'Author Guidelines Jurnal SINTA 2 (IEEE)', Rumpun_Ilmu: 'Teknik/IT', Gaya_Sitasi: 'IEEE', Font: 'Times New Roman', Ukuran_Font: '10', Spasi: '1.0', Margin_Cm: '2.5-2.5-2.5-2.5', Batas_Abstrak_Kata: '200', Aktif: 'Tidak', Profil_Aturan_JSON: '{"nama_template":"Jurnal SINTA 2 IEEE","jenis_dokumen":"Artikel Jurnal","aturan_sitasi":{"gaya":"IEEE","min_jumlah_referensi":25,"wajib_doi":true}}' }
    ];
    STATE.templates = demoTpls;
    STATE.demoTemplatesInitialized = true;
    var demoLabs = STATE.lab.length ? STATE.lab : [
      { ID_Data: 'LAB-001', Judul_Eksperimen: 'Kurva Kalibrasi Metilen Biru (UV-Vis 664 nm)', Preset_Tipe: 'kalibrasi', Rumpun_Ilmu: 'Sains/Kimia-Lab', Variabel_Satuan_JSON: 'pH 5, suhu 25 °C, pelarut akuades, n = 3', Data_Mentah_JSON: '2.0, 0.086, 0.088, 0.085\n5.0, 0.210, 0.208, 0.213\n10.0, 0.418, 0.415, 0.421\n15.0, 0.624, 0.629, 0.621\n20.0, 0.822, 0.829, 0.826' },
      { ID_Data: 'LAB-002', Judul_Eksperimen: 'Uji Variasi pH 3–9 Degradasi Metilen Biru (One-Way ANOVA)', Preset_Tipe: 'perlakuan', Rumpun_Ilmu: 'Sains/Kimia-Lab', Variabel_Satuan_JSON: 'Konsentrasi awal 20 mg/L, waktu 90 mnt, n = 3', Data_Mentah_JSON: 'pH 3, 63.4, 65.1, 64.1\npH 5, 91.2, 92.6, 91.8\npH 7, 77.3, 79.5, 78.4\npH 9, 54.0, 55.2, 54.6' },
      { ID_Data: 'LAB-003', Judul_Eksperimen: 'Validasi Kurva Standar Fenol (HPLC 270 nm)', Preset_Tipe: 'kalibrasi', Rumpun_Ilmu: 'Kesehatan/Farmasi', Variabel_Satuan_JSON: 'Fase gerak Metanol:Air 60:40, laju alir 1 mL/mnt, n = 3', Data_Mentah_JSON: '5.0, 12450, 12580, 12410\n10.0, 24980, 25120, 24890\n25.0, 62400, 62150, 62610\n50.0, 124800, 125100, 124450' }
    ];
    var demoBims = STATE.bimbingan.length ? STATE.bimbingan : [
      { ID_Catatan: 'BIM-001', Tanggal: '2026-12-02', Bab: 'Bab 1', Masukan_Pembimbing: 'Pertegas celah riset (research gap) pada stabilitas siklus ulang limbah riil.', Status: 'Selesai', Tindak_Lanjut: 'Ditambahkan rujukan Rahmawati2025 di paragraf akhir Bab 1.' },
      { ID_Catatan: 'BIM-002', Tanggal: '2026-12-06', Bab: 'Bab 2', Masukan_Pembimbing: 'Tambahkan perbandingan mekanisme adsorpsi vs fotokatalisis pada pH asam.', Status: 'Selesai', Tindak_Lanjut: 'Disusun tabel komparasi berdasarkan Sari2024 dan Pratama2023.' },
      { ID_Catatan: 'BIM-003', Tanggal: '2026-12-10', Bab: 'Bab 3', Masukan_Pembimbing: 'Lengkapi kemurnian reagen H2SO4, merek spektrofotometer UV-Vis, dan kontrol gelap.', Status: 'Proses', Tindak_Lanjut: 'Sedang dilengkapi di sub-bab 3.2 dan dicek lewat Audit Template.' },
      { ID_Catatan: 'BIM-004', Tanggal: '2026-12-12', Bab: 'Bab 4', Masukan_Pembimbing: 'Sertakan uji lanjut Tukey HSD setelah One-Way ANOVA pH 3–9.', Status: 'Belum', Tindak_Lanjut: 'Akan disisipkan dari menu Data Lab (LAB-002).' }
    ];
    var demoFeedbackInit = (STATE.feedback && STATE.feedback.rows && STATE.feedback.rows.length) ? STATE.feedback : {
      total: 3, rataRating: 4.7, sangatBerminat: 2, berminat: 1,
      rows: [
        { ID_Feedback: 'FB-DEMO-3', Waktu: '2026-12-13T09:15:00Z', Nama: 'Rina M.', Status_Pengguna: 'Mahasiswa S1', Rating: '5', Tingkat_Minat: 'Sangat Berminat', Fitur_Favorit: 'Data Lab Hitung Eksak, Humanizer (/humanizer)', Kritik_Saran: 'Sangat terbantu hitung kurva kalibrasi dan ANOVA langsung jadi grafik + tabel Bab 4!', Kontak_Opsional: 'rina.kimia@gmail.com' },
        { ID_Feedback: 'FB-DEMO-2', Waktu: '2026-12-12T14:40:00Z', Nama: 'Dr. Hendra', Status_Pengguna: 'Dosen / Pembimbing', Rating: '5', Tingkat_Minat: 'Sangat Berminat', Fitur_Favorit: 'Pustaka Anti-Halusinasi, Audit SINTA & Simulasi Sidang', Kritik_Saran: 'Konsep wajib pustaka terverifikasi DOI bagus untuk mencegah mahasiswa pakai sitasi palsu.', Kontak_Opsional: '-' },
        { ID_Feedback: 'FB-DEMO-1', Waktu: '2026-12-11T19:05:00Z', Nama: 'Fajar K.', Status_Pengguna: 'Mahasiswa S2/S3', Rating: '4', Tingkat_Minat: 'Berminat', Fitur_Favorit: 'Multi-AI Login Gmail, Workspace & Google Docs', Kritik_Saran: 'Alur 6 langkah di Mode Demo jelas; mohon tambahkan contoh template untuk rumpun Sosial.', Kontak_Opsional: '0812-xxxx-9910' }
      ]
    };
    var demoAi = STATE.ai.length ? STATE.ai : [
      { id: 'AI-001', penyedia: 'Google Gemini', model: 'gemini-flash-latest', modelTim: 'gemini-flash-latest', endpoint: 'https://generativelanguage.googleapis.com/v1beta', batas: 'Free Tier AI Studio (PDF & spektrum)', urutan: 1, aktif: true, jenis: 'gemini', preset: 'gemini', punyaKunci: true, sumberKunci: 'Tim', kunci: 'AIza••••••8xQ', hariIni: 12, berhasil: 12, gagal: 0, rataMs: 780, kunciUrl: 'https://aistudio.google.com/apikey' },
      { id: 'AI-002', penyedia: 'Groq', model: 'llama-3.3-70b-versatile', modelTim: 'llama-3.3-70b-versatile', endpoint: 'https://api.groq.com/openai/v1', batas: 'Cepat untuk parafrase & drafting', urutan: 2, aktif: true, jenis: 'openai', preset: 'groq', punyaKunci: true, sumberKunci: 'Pribadi', kunci: 'gsk_••••••4kM', hariIni: 4, berhasil: 4, gagal: 0, rataMs: 490, kunciUrl: 'https://console.groq.com/keys' },
      { id: 'AI-003', penyedia: 'OpenRouter', model: 'openrouter/free', modelTim: 'openrouter/free', endpoint: 'https://openrouter.ai/api/v1', batas: 'Login Gmail 1-klik (OAuth PKCE)', urutan: 3, aktif: true, jenis: 'openai', preset: 'openrouter', punyaKunci: false, punyaKunciPribadi: false, sumberKunci: '', kunci: '', oauthUrl: 'https://openrouter.ai/auth', oauthVia: '', oauthInfo: {}, hariIni: 0, berhasil: 0, gagal: 0, rataMs: 0, kunciUrl: 'https://openrouter.ai/settings/keys' },
      { id: 'AI-004', penyedia: 'Mistral', model: 'mistral-small-latest', modelTim: 'mistral-small-latest', endpoint: 'https://api.mistral.ai/v1', batas: 'Stabil untuk JSON & terjemahan', urutan: 4, aktif: false, jenis: 'openai', preset: 'mistral', punyaKunci: false, sumberKunci: '', kunci: '', hariIni: 0, berhasil: 0, gagal: 0, rataMs: 0, kunciUrl: 'https://console.mistral.ai/api-keys' }
    ];
    var demoUsers = STATE.users.length ? STATE.users : [
      { ID_User: 'USR-001', Email: 'ketua.tim@gmail.com', Nama: 'Dr. Hanifa Wijaya (Admin)', Peran: 'ADMIN', Status: 'Aktif' },
      { ID_User: 'USR-002', Email: 'rina.kimia@gmail.com', Nama: 'Rina Mahasiswa S1', Peran: 'MEMBER', Status: 'Aktif' },
      { ID_User: 'USR-003', Email: 'fajar.tesis@gmail.com', Nama: 'Fajar Mahasiswa S2', Peran: 'MEMBER', Status: 'Aktif' },
      { ID_User: 'USR-004', Email: 'dewi.peneliti@gmail.com', Nama: 'Dewi Peneliti Lab', Peran: 'MEMBER', Status: 'Aktif' }
    ];
    if (action === 'bootstrap') {
      var roleDemo = STATE.demoRole === 'ADMIN' ? 'ADMIN' : 'MEMBER';
      var bootDemo = {
        me: { email: 'demo@tim-riset.id', nama: roleDemo === 'ADMIN' ? 'Penguji Demo (Intip Admin)' : 'Penguji Demo (Peserta)', role: roleDemo },
        config: { app: 'AI Academic Workspace', versi: '2.6.5-turbo2', settings: { CATATAN_ETIKA: 'Mode Uji Coba Interaktif (' + (roleDemo === 'ADMIN' ? 'Intip Admin' : 'Peserta') + ') — setiap menu sudah berisi contoh data lengkap agar alur mudah dipahami. Beri masukan di tab Kritik & Saran!' } },
        ai: demoAi, pustaka: demoRefs, templates: demoTpls, lab: demoLabs, gap: STATE.gap, bimbingan: demoBims
      };
      if (roleDemo === 'ADMIN') {
        bootDemo.users = demoUsers;
        bootDemo.rahasia = { GOOGLE_CLIENT_ID: { ada: false, nilai: '' }, APP_URL: { ada: false, nilai: '' }, ADMIN_EMAILS: { ada: true, nilai: 'ketua.tim@gmail.com' } };
        bootDemo.feedback = demoFeedbackInit;
      }
      return { success: true, ms: 12, data: bootDemo };
    }
    if (action === 'lab.simpan') {
      var lbNew = { ID_Data: 'LAB-00' + (demoLabs.length + 1), Judul_Eksperimen: d.title || 'Eksperimen Baru', Preset_Tipe: d.preset || 'kalibrasi', Rumpun_Ilmu: d.discipline || 'Sains/Kimia-Lab', Variabel_Satuan_JSON: d.conditions || '', Data_Mentah_JSON: d.mentah || '' };
      demoLabs.unshift(lbNew); STATE.lab = demoLabs;
      return wrapSesudah({ success: true, ms: 30, data: lbNew, message: 'Data eksperimen disimpan (Demo).' });
    }
    if (action === 'lab.hapus') {
      STATE.lab = demoLabs.filter(function (x) { return x.ID_Data !== d.id; });
      return wrapSesudah({ success: true, ms: 25, message: 'Data eksperimen dihapus (Demo).' });
    }
    if (action === 'tpl.simpan') {
      var existing = demoTpls.find(function (row) { return row.ID_Template === d.ID_Template; });
      if (d.ID_Template && !existing) return { success: false, message: 'Template tidak ditemukan.' };
      var demoProfile = d.profil || {};
      var demoFormat = demoProfile.format_fisik || {};
      var nextTpl = Object.assign({}, existing || { ID_Template: 'TPL-DEMO-' + (++demoTemplateSequence), Pemilik_Email: STATE.me && STATE.me.email }, d, {
        Profil_Aturan_JSON: JSON.stringify(demoProfile)
      });
      nextTpl.Rumpun_Ilmu = demoProfile.rumpun_ilmu || nextTpl.Rumpun_Ilmu || 'Umum';
      nextTpl.Gaya_Sitasi = (demoProfile.aturan_sitasi || {}).gaya || nextTpl.Gaya_Sitasi || 'APA 7th';
      nextTpl.Font = demoFormat.font || nextTpl.Font || 'Times New Roman';
      nextTpl.Ukuran_Font = demoFormat.ukuran_font_pt || nextTpl.Ukuran_Font || 12;
      nextTpl.Spasi = demoFormat.spasi || nextTpl.Spasi || 1.5;
      if (nextTpl.Aktif === 'Ya') setDemoTplStatus(nextTpl, true);
      if (existing) Object.assign(existing, nextTpl);
      else demoTpls.unshift(nextTpl);
      return wrapSesudah({ success: true, data: nextTpl, message: 'Template disimpan (Demo).' });
    }
    function setDemoTplStatus(template, active) {
      if (active) demoTpls.forEach(function (row) {
        if (row.ID_Template !== template.ID_Template && tplKind(row) === tplKind(template) && tplOwner(row) === tplOwner(template)) row.Aktif = 'Tidak';
      });
      template.Aktif = active ? 'Ya' : 'Tidak';
    }
    if (action === 'tpl.status' || action === 'tpl.hapus') {
      var position = demoTpls.findIndex(function (row) { return row.ID_Template === d.id; });
      if (position < 0) return { success: false, message: 'Template tidak ditemukan.' };
      if (action === 'tpl.hapus') {
        demoTpls.splice(position, 1);
        return wrapSesudah({ success: true, message: 'Template dihapus (Demo).' });
      }
      if (d.aktif && !tplKind(demoTpls[position])) return { success: false, message: 'Edit template dan pilih jenis tulisan sebelum mengaktifkan.' };
      setDemoTplStatus(demoTpls[position], d.aktif);
      return wrapSesudah({ success: true, message: d.aktif ? 'Template diaktifkan (Demo).' : 'Template dinonaktifkan (Demo).' });
    }
    if (action === 'tpl.ekstrak') {
      var jenisDemo = d.jenisDokumen || 'Skripsi';
      var bagianDemo = {
        'Laporan Praktikum': ['Tujuan', 'Alat dan Bahan', 'Hasil Pengamatan'],
        'Skripsi': ['Pendahuluan', 'Tinjauan Pustaka', 'Metode Penelitian'],
        'Artikel Jurnal': ['Abstrak', 'Pendahuluan', 'Metode'],
        'Tesis': ['Pendahuluan', 'Kerangka Teoretis', 'Metodologi Penelitian']
      };
      return { success: true, ms: 220, data: { profil: {
        nama_template: 'Contoh Pedoman ' + jenisDemo, jenis_dokumen: jenisDemo,
        format_fisik: { font: 'Times New Roman', ukuran_font_pt: 12, spasi: 1.5 },
        struktur_bab_wajib: (bagianDemo[jenisDemo] || []).map(function (bab) { return { bab: bab }; }),
        catatan_penting: ['Contoh simulasi, bukan hasil pembacaan file Anda.']
      } }, message: 'Contoh hasil ekstraksi ditampilkan (Demo).' };
    }
    if (action === 'user.simpan') {
      var emU = String(d.email || '').trim().toLowerCase();
      var exU = demoUsers.find(function (x) { return x.Email.toLowerCase() === emU; });
      if (exU) {
        if (String(exU.Peran).toUpperCase() === 'ADMIN') {
          return { success: false, message: 'Akun Admin bersifat read-only di Mode Demo.' };
        }
        if (String(d.peran).toUpperCase() === 'ADMIN') {
          return { success: false, message: 'Di Mode Demo, anggota peserta tidak dapat diubah menjadi Admin.' };
        }
        exU.Nama = d.nama || exU.Nama;
        exU.Peran = 'MEMBER';
      } else {
        demoUsers.push({ ID_User: 'USR-00' + (demoUsers.length + 1), Email: emU, Nama: d.nama || emU.split('@')[0], Peran: 'MEMBER', Status: 'Aktif' });
      }
      STATE.users = demoUsers;
      return wrapSesudah({ success: true, ms: 30, message: exU ? 'Data anggota demo diperbarui.' : 'Anggota demo ditambahkan sebagai Peserta (di Mode Demo tidak dapat menjadi Admin).' });
    }
    if (action === 'user.hapus') {
      var targetDel = demoUsers.find(function (x) { return x.ID_User === d.id; });
      if (targetDel && String(targetDel.Peran).toUpperCase() === 'ADMIN') {
        return { success: false, message: 'Akun Admin bersifat read-only dan tidak dapat dihapus di Mode Demo.' };
      }
      STATE.users = demoUsers.filter(function (x) { return x.ID_User !== d.id; });
      return wrapSesudah({ success: true, ms: 25, message: 'Anggota demo dihapus.' });
    }
    if (action === 'feedback.kirim') {
      var fbRow = { ID_Feedback: 'FB-DEMO-' + ((STATE.feedback.rows || []).length + 1), Waktu: new Date().toISOString(), Nama: d.nama || 'Anonim', Status_Pengguna: d.status || 'Umum', Rating: String(d.rating || 5), Tingkat_Minat: d.minat || 'Berminat', Fitur_Favorit: Array.isArray(d.fitur) ? d.fitur.join(', ') : '', Kritik_Saran: d.kritik || '', Kontak_Opsional: d.kontak || '' };
      var rowsF = [fbRow].concat(STATE.feedback.rows || []);
      var sumF = rowsF.reduce(function (a, b) { return a + (Number(b.Rating) || 0); }, 0);
      STATE.feedback = { total: rowsF.length, rataRating: Math.round((sumF / rowsF.length) * 10) / 10, sangatBerminat: rowsF.filter(function (x) { return x.Tingkat_Minat === 'Sangat Berminat'; }).length, berminat: rowsF.filter(function (x) { return x.Tingkat_Minat === 'Berminat'; }).length, rows: rowsF };
      return { success: true, ms: 40, data: { id: fbRow.ID_Feedback }, message: 'Terima kasih! Kritik & saran Anda tercatat (Mode Demo offline).' };
    }
    if (action === 'feedback.list') return { success: true, ms: 15, data: STATE.feedback };
    if (action === 'ai.list') return { success: true, ms: 5, data: demoAi };
    if (action === 'ai.katalog') return { success: true, ms: 3, data: { kebutuhan: 'teks', urutan: ['gemini', 'groq', 'openrouter', 'mistral'], preset: { gemini: { penyedia: 'Google Gemini', model: [{ id: 'gemini-flash-latest', ket: 'Flash terbaru', gambar: true }] }, groq: { penyedia: 'Groq', model: [{ id: 'llama-3.3-70b-versatile', ket: 'Llama 3.3 70B', gambar: false }] }, openrouter: { penyedia: 'OpenRouter', oauthUrl: 'https://openrouter.ai/auth', model: [{ id: 'openrouter/free', ket: 'Router gratis ($0)', gambar: true, gratis: true }, { id: 'google/gemini-2.5-pro', ket: 'Gemini 2.5 Pro', gambar: true, gratis: false }, { id: 'anthropic/claude-sonnet-4', ket: 'Claude Sonnet 4', gambar: true, gratis: false }, { id: 'openai/gpt-4.1', ket: 'GPT-4.1', gambar: true, gratis: false }] }, mistral: { penyedia: 'Mistral', model: [{ id: 'mistral-small-latest', ket: 'Small terbaru', gambar: true }] } } } };
    if (action === 'ai.openrouterExchange') {
      var orItem = demoAi.find(function (x) { return x.preset === 'openrouter'; });
      if (orItem) { orItem.punyaKunci = true; orItem.punyaKunciPribadi = true; orItem.sumberKunci = 'Pribadi'; orItem.kunci = 'sk-or-••••••9xZ'; orItem.kunciPribadi = 'sk-or-••••••9xZ'; orItem.oauthVia = 'oauth'; orItem.oauthInfo = { via: 'oauth', isFreeTier: false, limitRemaining: 5.0, usage: 0.12 }; }
      STATE.ai = demoAi;
      return wrapSesudah({ success: true, ms: 180, data: { id: orItem && orItem.id, ada: true, samar: 'sk-or-••••••9xZ', sumber: 'Pribadi', via: 'oauth' }, message: 'Mode Demo: OpenRouter terhubung via OAuth PKCE (simulasi).' });
    }
    if (action === 'ai.openrouterStatus') return { success: true, ms: 120, data: { info: { isFreeTier: false, limitRemaining: 4.88, usage: 0.12 } }, message: 'Mode Demo: Sisa batas $4.8800 · Terpakai $0.1200' };
    if (action === 'ai.modelPribadi') {
      var mItem = demoAi.find(function (x) { return x.id === d.id; });
      if (mItem) { mItem.model = d.model; mItem.sumberModel = 'Pribadi'; }
      STATE.ai = demoAi;
      return wrapSesudah({ success: true, ms: 40, data: { id: d.id, model: d.model, sumberModel: 'Pribadi' }, message: 'Mode Demo: Model pribadi diubah ke ' + d.model + '.' });
    }
    if (action === 'ai.kunciPribadi') {
      var kItem = demoAi.find(function (x) { return x.id === d.id; });
      if (kItem) {
        if (d.nilai === '__HAPUS__') { kItem.punyaKunciPribadi = false; kItem.punyaKunci = false; kItem.sumberKunci = ''; kItem.kunci = ''; kItem.kunciPribadi = ''; kItem.oauthVia = ''; kItem.oauthInfo = {}; kItem.sumberModel = 'Tim'; kItem.model = kItem.modelTim || kItem.model; }
        else { kItem.punyaKunci = true; kItem.punyaKunciPribadi = true; kItem.sumberKunci = 'Pribadi'; kItem.kunci = 'key_••••••demo'; kItem.kunciPribadi = 'key_••••••demo'; kItem.oauthVia = 'manual'; }
      }
      STATE.ai = demoAi;
      return wrapSesudah({ success: true, ms: 45, message: d.nilai === '__HAPUS__' ? 'Mode Demo: Kunci pribadi diputus.' : 'Mode Demo: Kunci pribadi disimpan.' });
    }
    if (action === 'ai.simpan') {
      if (d.urutanIds) {
        STATE.ai = d.urutanIds.map(function (id, idx) { var x = demoAi.find(function (a) { return a.id === id; }); if (x) x.urutan = idx + 1; return x; }).filter(Boolean);
        return wrapSesudah({ success: true, ms: 30, message: 'Mode Demo: Urutan prioritas disimpan.' });
      }
      if (d.id) {
        var exAi = demoAi.find(function (x) { return x.id === d.id; });
        if (exAi) {
          if (d.hanyaModel) { exAi.model = d.model; exAi.modelTim = d.model; }
          else {
            exAi.penyedia = d.penyedia || exAi.penyedia;
            exAi.jenis = d.jenis || exAi.jenis;
            exAi.endpoint = d.endpoint || exAi.endpoint;
            exAi.model = d.model || exAi.model;
            exAi.modelTim = d.model || exAi.modelTim;
            exAi.batas = d.batas !== undefined ? d.batas : exAi.batas;
            exAi.aktif = d.aktif !== false && d.aktif !== 'Nonaktif';
          }
        }
        STATE.ai = demoAi;
        return wrapSesudah({ success: true, ms: 40, data: { id: d.id }, message: 'Mode Demo: Penyedia AI ' + (exAi ? exAi.penyedia : '') + ' diperbarui.' });
      }
      var newAi = { id: 'AI-00' + (demoAi.length + 1), penyedia: d.penyedia, model: d.model, modelTim: d.model, endpoint: d.endpoint, batas: d.batas || '', jenis: d.jenis || 'openai', preset: 'lain', urutan: demoAi.length + 1, aktif: d.aktif !== false, punyaKunci: false, sumberKunci: '', kunci: '', hariIni: 0, berhasil: 0, gagal: 0, rataMs: 0 };
      demoAi.push(newAi); STATE.ai = demoAi;
      return wrapSesudah({ success: true, ms: 45, data: { id: newAi.id }, message: 'Mode Demo: Penyedia AI ' + newAi.penyedia + ' ditambahkan.' });
    }
    if (action === 'ai.hapus') {
      STATE.ai = demoAi.filter(function (x) { return x.id !== d.id; });
      return wrapSesudah({ success: true, ms: 35, message: 'Mode Demo: Penyedia AI dihapus.' });
    }
    if (action === 'ai.uji') return { success: true, ms: 420, message: 'Mode Demo: koneksi simulasi berhasil (420 ms).' };
    if (action === 'coach.diagnosa') return { success: true, ms: 380, data: { diagnosa: { skor_kesehatan: 84, tahap_naskah: 'Revisi & Sitasi', ringkasan_2_kalimat: 'Struktur Bab 3 sudah rapi dengan notasi kimia tepat. Lengkapi merek instrumen UV-Vis dan sinkronkan Daftar Pustaka.', rekomendasi_aksi: [{ prioritas: 1, tingkat: 'Penting', masalah: 'Merek instrumen UV-Vis belum tertulis di Bab 3.', label_tombol: 'Audit Template', target_skill_id: 'TEMPLATE_ANALYZER' }, { prioritas: 2, tingkat: 'Penting', masalah: 'Periksa kesesuaian sitasi naskah terhadap 2 referensi Pustaka.', label_tombol: 'Audit Sitasi', target_skill_id: 'CITATION_AUDITOR' }] } } };
    if (action === 'skill.run') return { success: true, ms: 480, data: { skillId: d.skillId, penyedia: 'Demo AI', model: 'gemini-flash-latest', sumberKunci: 'Demo', teks: '### ' + (d.title || d.topic || 'Hasil Simulasi ' + d.skillId) + '\n\nEfisiensi degradasi metilen biru meningkat signifikan pada pH 5 mencapai **91,85 ± 0,74%** menggunakan katalis Fe_2O_3/SiO_2 dalam media H_2SO_4 0,1 M (Sari et al., 2024). Penjelasan muatan permukaan katalis perlu ditambahkan [BUTUH REFERENSI: PZC Fe2O3].\n\n> *Catatan Etika: Hasil simulasi Mode Demo — hubungkan backend GAS untuk pemrosesan AI nyata.*' } };
    if (action === 'ref.lookupDoi') return { success: true, ms: 210, data: { CiteKey: 'Contoh2024', DOI: d.doi, Judul: 'Metadata Terverifikasi CrossRef (Simulasi Demo)', Penulis: 'Wijaya, H., & Santoso, B.', Tahun: '2024', Jurnal_Penerbit: 'Journal of Applied Chemistry', Volume_Issue_Hal: 'Vol. 18(2)', Status_Verifikasi: 'CrossRef' }, message: 'Metadata CrossRef (Demo).' };
    if (action === 'ref.searchOpenAlex') return { success: true, ms: 260, data: demoRefs, message: '2 hasil literatur (Demo).' };
    if (action === 'ref.simpan') { var r = Object.assign({ ID_Ref: 'REF-00' + (demoRefs.length + 1) }, d); STATE.pustaka.push(r); return wrapSesudah({ success: true, data: r, message: 'Referensi disimpan (Demo).' }); }
    if (action === 'ref.auditSitasi') return { success: true, data: { totalSitasiUnik: 2, terverifikasi: ['(Sari et al., 2024)'], sitasiYatimBelumDiPustaka: ['(Pratama & Nugroho, 2023)'], pustakaBelumDisitasi: [] }, message: '1 sitasi yatim terdeteksi (Demo).' };
    if (action === 'ref.formatBib') return { success: true, data: { style: d.style || 'APA 7th', count: demoRefs.length, markdown: demoRefs.map(function (x) { return x.Penulis + ' (' + x.Tahun + '). ' + x.Judul + '. *' + x.Jurnal_Penerbit + '*. https://doi.org/' + x.DOI; }).join('\n\n') } };
    if (action === 'tpl.audit') {
      var activeDemo = activeForKind(demoTpls, d.jenisDokumen);
      if (!activeDemo) return { success: false, message: 'Belum ada template aktif untuk jenis ini.' };
      return { success: true, data: { template: { nama: activeDemo.Nama_Template, jenis: d.jenisDokumen }, laporan: { skor_kepatuhan: 86, ringkasan: 'Contoh hasil audit (Mode Demo), bukan penilaian naskah asli.', prioritas_perbaikan_top5: ['Cocokkan bagian wajib dengan pedoman aktif', 'Gunakan gaya sitasi secara konsisten'] } } };
    }
    if (action === 'lab.analisa') return { success: true, data: { analisa: { audit_kualitas_data: { status: 'Layak Analisis', catatan_kelengkapan: ['Replikasi n=3 lengkap', 'Nol outlier terdeteksi'] }, rekomendasi_analisis: { uji_statistik_disarankan: 'One-Way ANOVA + Tukey HSD', jenis_grafik_disarankan: 'Kurva regresi linier & diagram batang Mean ± SD' }, draf_narasi_bab4_markdown: '### 4.1 Validasi Kurva Kalibrasi\nKurva kalibrasi menunjukkan linearitas sangat baik dengan **R^2 = ' + (d.mathResult && d.mathResult.regresi ? d.mathResult.regresi.rSquared : '0,9984') + '** dan presisi RSD <= 1,43% (Sari et al., 2024). [VERIFIKASI LITERATUR: batas linearitas ICH Q2(R1)].' } } };
    if (action === 'gap.analisa') return { success: true, data: { hasil: { ringkasan_lanskap: 'Studi terdahulu berfokus pada efisiensi degradasi pada pH asam hingga netral dengan perbedaan mekanisme adsorpsi.', celah_penelitian: [{ judul_gap: 'Minimnya pengujian stabilitas siklus ulang (reusability) Fe2O3/SiO2 pada air limbah riil', bukti_dari_pustaka: 'Sari2024 dan Pratama2023 hanya menguji larutan sintetis.', saran_rumusan_masalah: 'Bagaimana stabilitas katalis Fe2O3/SiO2 selama 5 siklus regenerasi pada matriks limbah tekstil nyata?' }] } } };
    if (action === 'sidang.simulasi') return { success: true, data: { evaluasi: { skor_keseluruhan: 88, ringkasan_eksekutif: 'Naskah memiliki alur metodologi kuat dan konsisten.', evaluasi_3_agen: { penguji_metodologi: { skor: 89, kelemahan_kritis: ['Belum mencantumkan kontrol gelap (dark adsorption)'] }, editor_bahasa_jurnal: { skor: 91, kelemahan_kritis: ['Beberapa kalimat masih >38 kata'] }, reviewer_kebaruan: { skor: 84, kelemahan_kritis: ['Pertegas kebaruan dibanding Sari2024'] } }, prediksi_pertanyaan_sidang: [{ penguji: 'Metodologi', tingkat_kesulitan: 'Sulit', pertanyaan: 'Mengapa variasi pH dibatasi 3-9 dan bagaimana pengaruh PZC Fe2O3 terhadap adsorpsi?', panduan_jawaban: 'Jelaskan titik muatan nol (PZC) Fe2O3 sekitar pH 6-7 dan stabilitas struktur metilen biru.' }] } } };
    if (action === 'bim.simpan') { var b = Object.assign({ ID_Catatan: 'BIM-00' + (STATE.bimbingan.length + 1) }, d); STATE.bimbingan.push(b); return wrapSesudah({ success: true, data: b, message: 'Catatan bimbingan disimpan (Demo).' }); }
    if (action === 'migrasi.pindai') return { success: true, data: { sumberNama: 'Database_Lama_Demo', dryRun: true, laporan: [{ sheet: 'Pustaka_Referensi', sourceCount: 12, inserted: 10, updated: 2, skipped: 0, status: 'Siap (Dry-Run)' }, { sheet: 'Catatan_Bimbingan', sourceCount: 5, inserted: 5, updated: 0, skipped: 0, status: 'Siap (Dry-Run)' }] }, message: 'Dry-Run selesai (Demo).' };
    if (action === 'sinta.audit') {
      return { success: true, ms: 340, data: {
        metrics: { totalKataNaskah: 540, totalReferensiPustaka: demoRefs.length, persenPustakaPrimer: 100, persenMutakhir5Tahun: 100, persenMemilikiDOI: 100, skorKelengkapanIMRAD: 60 },
        laporan: {
          skor_arjuna: 74, prediksi_level: 'SINTA 2', target_disarankan: d.targetLevel || 'SINTA 2',
          ringkasan_eksekutif: 'Rasio pustaka primer (100%) dan DOI aktif memenuhi kriteria SINTA 2. Lengkapi Abstrak dual-bahasa (ID+EN) dan Bab 4-5 agar struktur IMRAD mencapai 100%.',
          skor_dimensi: { kebaruan_novelty: 78, kedalaman_metode: 82, hasil_pembahasan: 66, mutu_referensi_doi: 86, sistematika_imrad_ojs: 64 },
          checklist_ojs: [
            { kriteria: 'Rasio Referensi Primer & DOI CrossRef', status: 'Siap', bukti: '100% referensi memiliki DOI terverifikasi.', saran: 'Tambahkan hingga minimal 15-20 pustaka mutakhir (<=5 tahun).' },
            { kriteria: 'Abstrak ID + EN (150-250 kata) & Kata Kunci', status: 'Belum Ada', bukti: 'Abstrak belum terdeteksi di naskah Editor.', saran: 'Jalankan Generator Abstrak di tab Edit.' },
            { kriteria: 'Struktur IMRAD & Replikabilitas Metode', status: 'Perlu Perbaikan', bukti: 'Bab 3 lengkap, Bab 4-5 belum tersedia.', saran: 'Sisipkan hasil deterministik Data Lab ke Bab 4.' }
          ],
          rencana_naik_peringkat: [
            { prioritas: 1, aksi: 'Tambahkan Abstrak ID+EN dan 3-5 kata kunci sesuai kaidah OJS.', dampak_skor: '+8 poin ARJUNA' },
            { prioritas: 2, aksi: 'Lengkapi Bab 4 (Hasil & Pembahasan) + uji statistik ANOVA & bandingkan dengan 5 studi Scopus terbaru.', dampak_skor: '+10 poin (menuju SINTA 1)' }
          ],
          catatan_plagiarisme: 'Wajib uji kemiripan Turnitin/iThenticate (<15-20%) sebelum submit OJS.'
        }
      }, message: 'Audit SINTA 1-6 / ARJUNA selesai (Demo).' };
    }
    if (action === 'humanizer.proses') {
      var raw = String(d.text || '');
      var scan = {
        totalKata: raw.trim() ? raw.trim().split(/\s+/).length : 0,
        variasiRitmeCV: 0.24, skorAlamiAwal: 68, totalPolaTerdeteksi: 3,
        temuan: [
          { kategori: 'Kosakata Klise AI (EN/ID)', jumlah: 2, contoh: ['krusial', 'komprehensif'] },
          { kategori: 'Pembuka Basa-basi', jumlah: 1, contoh: ['Penting untuk dicatat bahwa'] }
        ]
      };
      if (d.auditOnly) return { success: true, ms: 2, data: { scan: scan, hasil: null }, message: 'Pemindaian pola AI selesai (0 ms).' };
      var teksHasil = raw.replace(/penting untuk dicatat bahwa\s*/gi, '').replace(/krusial/gi, 'utama').replace(/komprehensif/gi, 'menyeluruh');
      if (teksHasil === raw) teksHasil = raw + ' (Kalimat telah disunting agar ritme lebih alami dan lugas tanpa mengubah angka, rumus kimia, maupun sitasi.)';
      return { success: true, ms: 310, data: {
        scan: scan, teks: teksHasil, penyedia: 'Demo AI', model: 'gemini-flash-latest',
        hasil: {
          skor_alami_sebelum: 68, skor_alami_sesudah: 91,
          pola_ai_dibersihkan: [
            { kategori: 'Kosakata Klise AI', contoh_asli: 'krusial / komprehensif', perbaikan: 'utama / menyeluruh' },
            { kategori: 'Ritme Kalimat', contoh_asli: 'Panjang kalimat seragam', perbaikan: 'Variasi klausa singkat dan majemuk EYD V' }
          ],
          teks_hasil: teksHasil,
          catatan_editor: 'Seluruh angka, satuan, rumus kimia, dan sitasi dipertahankan 100% utuh.'
        }
      }, message: 'Humanizer selesai (Demo).' };
    }
    if (action === 'sistem.bersihkanCache') return { success: true, ms: 15, data: { cleared: true }, message: 'Cache server L1 & L2 dibersihkan (Demo).' };
    return wrapSesudah({ success: true, message: 'Aksi ' + action + ' dijalankan dalam Mode Demo Lokal.' });
  };

  /* ==================== ROUTER SPA 0ms + PENJAGA SEQ (TURBO2 §4.5) ==================== */
  var _navSeq = 0;
  var ROUTE_PREFETCH = {
    pustaka: [['ref.list', {}]],
    template: [['tpl.list', {}]],
    lab: [['lab.list', {}]],
    riset: [['gap.list', {}], ['bim.list', {}]],
    ai: [['ai.list', {}], ['ai.katalog', {}]],
    admin: [['user.list', {}], ['rahasia.list', {}]]
  };

  var ADMIN_ROUTES = { admin: 1, migrasi: 1 };
  function isAdminUser() { return !!(STATE.me && STATE.me.role === 'ADMIN'); }

  function navigate(route) {
    _navSeq++;
    var target = $('page-' + route) ? route : 'workspace';
    if (ADMIN_ROUTES[target] && !isAdminUser()) {
      toast('Akses ditolak. Menu Admin & Migrasi DB hanya untuk peran Admin.', 'warn');
      target = 'workspace';
    }
    if (target === 'feedback' && !API.isDemoMode()) {
      target = 'workspace';
    }
    $$('.page').forEach(function (p) { p.classList.toggle('active', p.id === 'page-' + target); });
    $$('.nav-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.route === target); });
    $$('.demo-step').forEach(function (b) { b.classList.toggle('active', b.dataset.tour === target); });
    if (location.hash !== '#/' + target) history.replaceState(null, '', '#/' + target);
    if (target === 'ai' && STATE.aiWidget) STATE.aiWidget.muat(STATE.ai);
  }

  function switchSbTab(tab) {
    $$('.sb-tab').forEach(function (b) {
      var on = b.dataset.sbtab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.sb-pane').forEach(function (p) { p.classList.toggle('active', p.id === 'sb-' + tab); });
  }

  /* ==================== HYDRATE DATA & RENDERERS ==================== */
  function hydrate(boot) {
    STATE.me = boot.me || STATE.me;
    STATE.config = boot.config || STATE.config;
    STATE.ai = boot.ai || [];
    STATE.pustaka = boot.pustaka || [];
    STATE.templates = boot.templates || [];
    STATE.lab = boot.lab || [];
    STATE.gap = boot.gap || [];
    STATE.bimbingan = boot.bimbingan || [];
    STATE.users = boot.users || [];
    STATE.rahasia = boot.rahasia || {};
    if (boot.feedback) STATE.feedback = boot.feedback;

    var isAdmin = isAdminUser();
    var isDemo = API.isDemoMode();
    $$('.admin-only').forEach(function (el) { el.hidden = !isAdmin; });
    $$('.demo-only').forEach(function (el) { el.hidden = !isDemo; });
    var btnDemoRole = $('btnDemoRoleToggle');
    if (btnDemoRole && isDemo) {
      btnDemoRole.textContent = isAdmin ? 'Kembali ke Peserta' : 'Lihat Mode Admin';
    }
    var pill = $('topRolePill');
    if (pill && STATE.me) {
      pill.hidden = false;
      pill.textContent = isDemo ? (isAdmin ? 'Demo · Intip Admin' : 'Demo · Peserta') : (isAdmin ? 'Admin' : 'Peserta');
      pill.className = 'role-pill ' + (isAdmin ? 'is-admin' : 'is-peserta');
      pill.title = (STATE.me.nama || STATE.me.email || '') + ' (' + (isAdmin ? 'Admin' : 'Peserta') + ')';
    }
    if (!isAdmin && ($('page-admin').classList.contains('active') || $('page-migrasi').classList.contains('active'))) {
      navigate('workspace');
    }
    if (!isDemo && $('page-feedback') && $('page-feedback').classList.contains('active')) {
      navigate('workspace');
    }
    if (STATE.config && STATE.config.settings && STATE.config.settings.CATATAN_ETIKA) {
      $('ethicsText').textContent = STATE.config.settings.CATATAN_ETIKA;
    }
    if (STATE.config && STATE.config.defaultDocsId && !$('wsDocUrl').value) {
      $('wsDocUrl').value = STATE.config.defaultDocsId;
    }

    renderTopAi();
    renderRefs();
    renderTemplates();
    renderLabSaved();
    renderBimbingan();
    renderUsers();
    renderRahasia();
    renderFeedbackAdmin();
    renderHistory();

    if (!STATE.aiWidget) {
      STATE.aiWidget = AiSetup.pasang($('aiSetupContainer'), {
        isAdmin: isAdmin,
        api: API.call,
        toast: toast,
        saatBerubah: function () { refreshBootstrap(true); }
      });
    }
  }

  function renderTopAi() {
    var active = STATE.ai.find(function (p) { return p.aktif && p.punyaKunciPribadi && !p.dingin; })
      || STATE.ai.find(function (p) { return p.aktif && p.punyaKunci && !p.dingin; })
      || STATE.ai.find(function (p) { return p.aktif && p.punyaKunciPribadi; })
      || STATE.ai.find(function (p) { return p.aktif && p.punyaKunci; });
    if (active) {
      $('topAiDot').className = 'dot';
      var lblSumber = active.oauthVia === 'oauth' ? 'OAuth' : (active.sumberKunci || 'Aktif');
      $('topAiLabel').textContent = active.penyedia + ' · ' + active.model + ' (' + lblSumber + ')';
    } else {
      $('topAiDot').className = 'dot warn';
      $('topAiLabel').textContent = 'Set Kunci AI';
    }
  }

  function renderRefs() {
    var q = ($('refSearch').value || '').toLowerCase();
    var filtered = STATE.pustaka.filter(function (r) {
      return !q || (r.CiteKey + ' ' + r.Judul + ' ' + r.Penulis + ' ' + r.DOI + ' ' + r.Tag).toLowerCase().indexOf(q) > -1;
    });
    $('cntRef').textContent = STATE.pustaka.length;
    $('chkLibCnt').textContent = STATE.pustaka.length;
    $('refTableBody').innerHTML = filtered.length ? filtered.map(function (r) {
      var bc = r.Status_Verifikasi === 'CrossRef' || r.Status_Verifikasi === 'OpenAlex' ? 'b-ok' : 'b-amber';
      return '<tr><td><span class="tag-mono">' + esc(r.CiteKey) + '</span></td>' +
        '<td><b>' + esc(r.Judul) + '</b><div style="font-size:11.5px;color:var(--ink-2)">' + esc(r.Penulis) + (r.Jurnal_Penerbit ? ' · ' + esc(r.Jurnal_Penerbit) : '') + '</div>' +
        (r.DOI ? '<div class="mono" style="font-size:11px;color:var(--muted)">DOI: ' + esc(r.DOI) + '</div>' : '') + '</td>' +
        '<td class="mono">' + esc(r.Tahun) + '</td>' +
        '<td><span class="badge ' + bc + '">' + esc(r.Status_Verifikasi || 'Manual') + '</span></td>' +
        '<td><div class="row"><button class="btn sm" data-insref="' + esc(r.CiteKey) + '">Sisip</button><button class="btn sm danger" data-delref="' + esc(r.ID_Ref) + '">Hapus</button></div></td></tr>';
    }).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px">Belum ada referensi. Tambah via DOI CrossRef atau cari di OpenAlex di atas.</td></tr>';
  }

  function renderTemplates() {
    $('cntTpl').textContent = STATE.templates.length;
    renderWorkspaceTemplate();
    renderAuditTarget();
    var owner = tplOwner({ Pemilik_Email: STATE.me && STATE.me.email });
    $('tplListContainer').innerHTML = TEMPLATE_TYPES.concat(['']).map(function (kind) {
      var rows = STATE.templates.filter(function (row) { return tplKind(row) === kind; });
      if (!kind && !rows.length) return '';
      var selected = activeForKind(STATE.templates, kind);
      return '<section class="tpl-group"><h3>' + (kind || 'Belum Ditentukan') + '</h3>' + (rows.length ? rows.map(function (row) {
        var id = esc(row.ID_Template), active = row.Aktif === 'Ya', shared = tplOwner(row) === 'tim';
        var canManage = API.isDemoMode() || isAdminUser() || (!shared && tplOwner(row) === owner);
        var status = active ? (shared && selected !== row ? 'Bawaan tim' : 'Aktif') : 'Nonaktif';
        var ownerLabel = shared ? 'Tim' : (tplOwner(row) === owner ? 'Milik saya' : row.Pemilik_Email);
        return '<div class="card tpl-row"><div><b>' + esc(row.Nama_Template) + '</b> <span class="badge ' +
          (active ? 'b-ok' : '') + '">' + status + '</span><div class="writing-note">' + esc(ownerLabel) +
          ' · Sitasi ' + esc(row.Gaya_Sitasi) + ' · ' + esc(row.Font) + ' ' + esc(row.Ukuran_Font) + ' pt</div></div>' +
          (canManage ? '<div class="row">' + (kind || active ? '<button class="btn sm ' + (active ? '' : 'primary') +
            '" type="button" data-tpl-status="' + id + '" data-active="' + (!active) + '">' + (active ? 'Nonaktifkan' : 'Aktifkan') + '</button>' : '') +
            '<button class="btn sm" type="button" data-edittpl="' + id + '">Edit</button>' +
            '<button class="btn sm danger" type="button" data-deltpl="' + id + '">Hapus</button></div>' : '') + '</div>';
      }).join('') : '<p class="writing-note">Belum ada template.</p>') + '</section>';
    }).join('');
  }

  function renderLabSaved() {
    $('labSavedList').innerHTML = STATE.lab.length ? STATE.lab.map(function (l) {
      var pLbl = l.Preset_Tipe === 'perlakuan' ? 'One-Way ANOVA' : 'Kurva Kalibrasi';
      return '<div class="card" style="padding:10px 12px;background:var(--bg);display:flex;justify-content:space-between;align-items:center;gap:8px">' +
        '<div><b>' + esc(l.Judul_Eksperimen) + '</b><div style="font-size:11.5px;color:var(--ink-2)">' + esc(pLbl) + ' · ' + esc(l.Rumpun_Ilmu) + '</div></div>' +
        '<div class="row">' +
          (l.Data_Mentah_JSON ? '<button class="btn sm primary" data-loadlab="' + esc(l.ID_Data) + '" type="button">Muat</button>' : '') +
          '<button class="btn sm danger" data-dellab="' + esc(l.ID_Data) + '" type="button">Hapus</button>' +
        '</div></div>';
    }).join('') : '<p style="color:var(--muted);font-size:12.5px">Belum ada data eksperimen tersimpan.</p>';
  }

  function renderBimbingan() {
    $('bimTableBody').innerHTML = STATE.bimbingan.length ? STATE.bimbingan.map(function (b) {
      var sc = b.Status === 'Selesai' ? 'b-ok' : (b.Status === 'Proses' ? 'b-blue' : 'b-amber');
      return '<tr><td class="mono">' + esc(b.Tanggal) + '</td><td><b>' + esc(b.Bab) + '</b></td><td>' + esc(b.Masukan_Pembimbing) + '</td>' +
        '<td><span class="badge ' + sc + '">' + esc(b.Status) + '</span></td><td>' + esc(b.Tindak_Lanjut || '-') + '</td>' +
        '<td><button class="btn sm danger" data-delbim="' + esc(b.ID_Catatan) + '">Hapus</button></td></tr>';
    }).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px">Belum ada catatan bimbingan.</td></tr>';
  }

  function renderUsers() {
    var inDemo = API.isDemoMode();
    $('userTableBody').innerHTML = STATE.users.map(function (u) {
      var isAdm = String(u.Peran || '').toUpperCase() === 'ADMIN';
      var lblPeran = isAdm ? 'Admin' : 'Peserta';
      var nextPeran = isAdm ? 'MEMBER' : 'ADMIN';
      var btnToggle, btnDel;
      if (inDemo && isAdm) {
        btnToggle = '<button class="btn sm" type="button" disabled title="Read-only di Mode Demo">Jadikan Peserta</button>';
        btnDel = '<button class="btn sm danger" type="button" disabled title="Read-only di Mode Demo">Hapus</button>';
      } else if (inDemo && !isAdm) {
        btnToggle = '<button class="btn sm" type="button" disabled title="Di Mode Demo, Peserta tidak dapat dinaikkan menjadi Admin">Khusus Peserta</button>';
        btnDel = '<button class="btn sm danger" data-deluser="' + esc(u.ID_User) + '" type="button">Hapus</button>';
      } else {
        btnToggle = '<button class="btn sm" data-toggleuser="' + esc(u.ID_User) + '" data-nextrole="' + nextPeran + '" type="button">' + (isAdm ? 'Jadikan Peserta' : 'Jadikan Admin') + '</button>';
        btnDel = '<button class="btn sm danger" data-deluser="' + esc(u.ID_User) + '" type="button">Hapus</button>';
      }
      return '<tr><td class="mono">' + esc(u.Email) + '</td><td>' + esc(u.Nama) + '</td><td><span class="badge ' + (isAdm ? 'b-blue' : 'b-gray') + '">' + lblPeran + '</span></td>' +
        '<td><span class="badge ' + (u.Status === 'Aktif' ? 'b-ok' : 'b-bad') + '">' + esc(u.Status) + '</span></td>' +
        '<td><div class="row">' + btnToggle + btnDel + '</div></td></tr>';
    }).join('');
  }

  function renderFeedbackAdmin() {
    var tb = $('fbAdminTableBody');
    if (!tb) return;
    var fb = STATE.feedback || { total: 0, rataRating: 0, sangatBerminat: 0, berminat: 0, rows: [] };
    if ($('kpiFbTotal')) $('kpiFbTotal').textContent = fb.total || 0;
    if ($('kpiFbAvg')) $('kpiFbAvg').textContent = fb.total ? (fb.rataRating + ' / 5 ★') : '-';
    if ($('kpiFbMinat')) $('kpiFbMinat').textContent = (fb.sangatBerminat || 0) + (fb.berminat || 0);
    var rows = fb.rows || [];
    tb.innerHTML = rows.length ? rows.map(function (r) {
      var tgl = String(r.Waktu || '').slice(0, 16).replace('T', ' ');
      var mc = r.Tingkat_Minat === 'Sangat Berminat' ? 'b-ok' : (r.Tingkat_Minat === 'Berminat' ? 'b-blue' : 'b-amber');
      return '<tr><td class="mono" style="white-space:nowrap">' + esc(tgl) + '</td>' +
        '<td><b>' + esc(r.Nama || 'Anonim') + '</b><div style="font-size:11px;color:var(--ink-2)">' + esc(r.Status_Pengguna || '-') + '</div></td>' +
        '<td class="mono"><b>' + esc(r.Rating) + '/5 ★</b></td>' +
        '<td><span class="badge ' + mc + '">' + esc(r.Tingkat_Minat || '-') + '</span></td>' +
        '<td style="font-size:11.5px">' + esc(r.Fitur_Favorit || '-') + '</td>' +
        '<td style="font-size:12px">' + esc(r.Kritik_Saran || '') + '</td>' +
        '<td class="mono" style="font-size:11px">' + esc(r.Kontak_Opsional || '-') + '</td></tr>';
    }).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:16px">Belum ada kritik &amp; saran dari Mode Demo. Bagikan tautan <code class="mono">?demo=1</code> ke calon pengguna!</td></tr>';
  }

  function renderRahasia() {
    var locked = API.isDemoMode();
    if (locked) {
      if ($('admClientId')) $('admClientId').value = '••••••••••.apps.googleusercontent.com (Terkunci di Demo)';
      if ($('admAppUrl')) $('admAppUrl').value = 'https://assitenpenulisanilmiah.vercel.app/';
      if ($('admEmails')) $('admEmails').value = 'ketua.tim@gmail.com (Terkunci di Demo)';
    } else {
      if (STATE.rahasia.GOOGLE_CLIENT_ID) $('admClientId').value = STATE.rahasia.GOOGLE_CLIENT_ID.nilai || '';
      if (STATE.rahasia.APP_URL) $('admAppUrl').value = STATE.rahasia.APP_URL.nilai || '';
      if (STATE.rahasia.ADMIN_EMAILS) $('admEmails').value = STATE.rahasia.ADMIN_EMAILS.nilai || '';
    }
    ['admClientId', 'admAppUrl', 'admEmails'].forEach(function (id) {
      var el = $(id);
      if (el) { el.disabled = locked; el.readOnly = locked; }
    });
    ['btnSaveRahasia', 'btnChangeDarurat', 'btnFlushLogs', 'btnClearCache', 'btnMigRun'].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.disabled = locked;
        el.title = locked ? 'Terkunci di Mode Demo — hanya dapat diubah saat login sebagai Admin nyata' : '';
      }
    });
  }

  /* ==================== RIWAYAT LOCALSTORAGE ==================== */
  function saveHistory(title, text) {
    try {
      var list = JSON.parse(localStorage.getItem('acw:hist') || '[]');
      list.unshift({ t: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }), title: title, text: text });
      localStorage.setItem('acw:hist', JSON.stringify(list.slice(0, 10)));
      renderHistory();
    } catch (e) { }
  }

  function renderHistory() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem('acw:hist') || '[]'); } catch (e) { }
    $('historyList').innerHTML = list.length ? list.map(function (h, i) {
      return '<div class="card" style="padding:8px 10px;background:var(--bg);display:grid;gap:4px">' +
        '<div class="row" style="justify-content:space-between"><b style="font-size:12px">' + esc(h.title) + '</b><span class="mono" style="font-size:10.5px;color:var(--muted)">' + esc(h.t) + '</span></div>' +
        '<div style="font-size:11.5px;color:var(--ink-2)">' + esc(h.text.slice(0, 90)) + '...</div>' +
        '<button class="btn sm" data-openhist="' + i + '">Buka di Output</button></div>';
    }).join('') : '<p style="font-size:12px;color:var(--muted)">Belum ada riwayat lokal.</p>';
  }

  function showOutput(title, text, meta) {
    STATE.lastOutput = text || '';
    $('aiOutputTitle').textContent = title || 'Hasil AI';
    $('aiOutputMeta').textContent = meta || 'Terverifikasi';
    $('aiOutputBody').innerHTML = renderMd(STATE.lastOutput) +
      '<p style="font-size:11px;color:var(--muted);font-style:italic;margin-top:8px">Hasil AI — wajib diverifikasi ulang terhadap sumber literatur asli &amp; pembimbing.</p>';
    $('aiOutputCard').hidden = false;
    saveHistory(title, STATE.lastOutput);
  }

  async function refreshBootstrap(fresh) {
    var main = document.querySelector('.main-wrap');
    if (fresh && main) main.classList.add('is-reloading');
    try {
      await API.swr('bootstrap', 'bootstrap', {}, {
        fresh: !!fresh, ttl: 30000,
        onData: function (data) { hydrate(data); }
      });
    } finally {
      if (main) main.classList.remove('is-reloading');
      updatePerfBadge();
    }
  }

  /** §3.10 gas-scale-turbo2: Simpan/Hapus + baca ulang bootstrap dalam 1 eksekusi (_sesudah). */
  async function writeSync(action, payload) {
    var r = await API.call(action, payload, { sesudah: [['bootstrap', {}]] });
    if (r && r.success) {
      if (r.sesudah && r.sesudah[0] && r.sesudah[0].success && r.sesudah[0].data) {
        API.Store.set('bootstrap', r.sesudah[0].data);
        hydrate(r.sesudah[0].data);
        updatePerfBadge();
      } else {
        await refreshBootstrap(true);
      }
    }
    return r;
  }

  window.__ACW = {
    $: $, $$: $$, esc: esc, STATE: STATE, toast: toast, renderMd: renderMd, runBusy: runBusy,
    navigate: navigate, switchSbTab: switchSbTab, hydrate: hydrate, showOutput: showOutput,
    renderRefs: renderRefs, renderTemplates: renderTemplates, renderBimbingan: renderBimbingan,
    renderHistory: renderHistory, refreshBootstrap: refreshBootstrap, writeSync: writeSync,
    initTheme: initTheme, ROUTE_PREFETCH: ROUTE_PREFETCH, updatePerfBadge: updatePerfBadge,
    activeForKind: activeForKind, workspaceTemplate: workspaceTemplate, renderWorkspaceTemplate: renderWorkspaceTemplate,
    renderAuditTarget: renderAuditTarget, tplProfile: tplProfile, tplKind: tplKind
  };
})();

/* ==================== PART 2: EVENT HANDLERS & INIT ==================== */
(function () {
  'use strict';
  var A = window.__ACW;
  var $ = A.$, $$ = A.$$, esc = A.esc, STATE = A.STATE, toast = A.toast;
  var writingWorkspace;

  function updateEditorStats() {
    var ta = $('docEditor'), v = ta.value || '';
    var words = v.trim() ? v.trim().split(/\s+/).length : 0;
    var sel = v.slice(ta.selectionStart, ta.selectionEnd);
    var selWords = sel.trim() ? sel.trim().split(/\s+/).length : 0;
    STATE.lastSelStart = ta.selectionStart;
    STATE.lastSelEnd = ta.selectionEnd;
    $('statWords').textContent = words + ' kata';
    $('statSel').textContent = selWords + ' kata';
    $('statChars').textContent = v.length.toLocaleString('id-ID');
    updateChapterPills(v);
  }

  var CHAPTER_DEFS = {
    ABSTRAK: { re: /^ABSTRAK\b/im, starter: 'ABSTRAK\nRingkasan tujuan penelitian, metode, hasil utama, dan kesimpulan (150-250 kata).\nKata Kunci: kata kunci 1, kata kunci 2, kata kunci 3' },
    'BAB 1': { re: /^BAB\s+(?:1|I)\b/im, starter: 'BAB 1. PENDAHULUAN\n1.1 Latar Belakang\nUraikan masalah utama penelitian dan urgensi kajian berdasarkan pustaka terverifikasi.\n\n1.2 Rumusan Masalah\n1. Bagaimana ...?\n\n1.3 Tujuan Penelitian\nMenganalisis ...' },
    'BAB 2': { re: /^BAB\s+(?:2|II)\b/im, starter: 'BAB 2. TINJAUAN PUSTAKA\n2.1 Landasan Teori\nRingkas teori kunci dan penelitian terdahulu dari menu Pustaka Anda.' },
    'BAB 3': { re: /^BAB\s+(?:3|III)\b/im, starter: 'BAB 3. METODOLOGI PENELITIAN\n3.1 Alat dan Bahan\nCantumkan spesifikasi alat, merek, serta kemurnian bahan.\n\n3.2 Prosedur dan Analisis Data\nJelaskan tahapan pengujian dan analisis statistik (mis. One-Way ANOVA).' },
    'BAB 4': { re: /^BAB\s+(?:4|IV)\b/im, starter: 'BAB 4. HASIL DAN PEMBAHASAN\n4.1 Analisis Data Eksperimen\nSajikan hasil hitung deterministik dari menu Data Lab dan bandingkan dengan literatur.' },
    'BAB 5': { re: /^BAB\s+(?:5|V)\b/im, starter: 'BAB 5. KESIMPULAN DAN SARAN\n5.1 Kesimpulan\nJawab setiap poin rumusan masalah secara ringkas berdasarkan temuan Bab 4.\n\n5.2 Saran\nRekomendasi penelitian lanjutan.' }
  };

  function updateChapterPills(text) {
    var bar = $('chapterBar'); if (!bar) return;
    var v = text !== undefined ? text : (($('docEditor') && $('docEditor').value) || '');
    bar.querySelectorAll('[data-ch]').forEach(function (btn) {
      var ch = btn.dataset.ch;
      if (ch === 'ALL') { btn.classList.toggle('has-content', v.trim().length > 0); return; }
      var def = CHAPTER_DEFS[ch];
      btn.classList.toggle('has-content', !!(def && findChapter(def, v)));
    });
  }

  function findChapter(def, text) {
    return new RegExp('^(?:#{1,6}[ \\t]+)?' + def.re.source.slice(1), def.re.flags).exec(text);
  }

  function draftStorageKey() {
    var email = (STATE.me && STATE.me.email) || (API.loadSession && API.loadSession().email) || 'anon';
    return 'acw:draft:' + String(email).toLowerCase();
  }

  var _autoSaveTimer = null;
  function saveLocalDraft() {
    if (API.isDemoMode() || $('appShell').hidden) return;
    try {
      var payload = {
        text: ($('docEditor') && $('docEditor').value) || '',
        docUrl: ($('wsDocUrl') && $('wsDocUrl').value) || '',
        topic: ($('inTopic') && $('inTopic').value) || '',
        ts: Date.now()
      };
      localStorage.setItem(draftStorageKey(), JSON.stringify(payload));
      var d = new Date(payload.ts);
      var hhmm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      if ($('autosaveStatus')) $('autosaveStatus').textContent = 'Tersimpan otomatis ' + hhmm;
    } catch (e) { }
  }

  function scheduleAutoSave() {
    if (API.isDemoMode() || $('appShell').hidden) return;
    if ($('autosaveStatus')) $('autosaveStatus').textContent = 'Menyimpan...';
    if (_autoSaveTimer) clearTimeout(_autoSaveTimer);
    _autoSaveTimer = setTimeout(saveLocalDraft, 450);
  }

  function restoreLocalDraft() {
    if (API.isDemoMode()) return;
    try {
      var raw = localStorage.getItem(draftStorageKey());
      if (!raw) {
        if ($('autosaveStatus')) $('autosaveStatus').textContent = 'Auto-save aktif';
        return;
      }
      var d = JSON.parse(raw);
      if (d && d.text && $('docEditor') && !$('docEditor').value.trim()) {
        $('docEditor').value = d.text;
        if (d.docUrl && $('wsDocUrl') && !$('wsDocUrl').value) $('wsDocUrl').value = d.docUrl;
        if (d.topic && $('inTopic') && !$('inTopic').value) $('inTopic').value = d.topic;
        updateEditorStats();
        var dt = new Date(d.ts || Date.now());
        var hhmm = String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0');
        if ($('autosaveStatus')) $('autosaveStatus').textContent = 'Dipulihkan · ' + hhmm;
      }
    } catch (e) { }
  }

  function setLastDocLink(url) {
    var a = $('btnOpenLastDoc');
    if (!a) return;
    if (url && /^https:\/\//i.test(url)) { a.href = url; a.hidden = false; }
    else { a.href = '#'; a.hidden = true; }
  }

  function getSelectedInEditor() {
    var ta = $('docEditor');
    return (ta.value || '').slice(ta.selectionStart, ta.selectionEnd).trim();
  }

  async function completeOpenRouterOAuth(pend) {
    A.navigate('ai');
    toast('Menyelesaikan koneksi OpenRouter secara aman di server...', 'ok');
    var r = await A.writeSync('ai.openrouterExchange', pend);
    if (r && r.success) {
      if (STATE.aiWidget) STATE.aiWidget.muat(STATE.ai);
      toast(r.message || 'OpenRouter berhasil terhubung!', 'ok');
    } else {
      toast((r && r.message) || 'Gagal menyelesaikan OAuth OpenRouter.', 'bad');
    }
  }

  function enterApp(bootData) {
    $('loginScreen').hidden = true;
    $('appShell').hidden = false;
    A.hydrate(bootData);
    var route = (location.hash || '').replace(/^#\/?/, '') || 'workspace';
    A.navigate(A._pendingOrOAuth ? 'ai' : route);
    if (typeof A.runLabCalcLocal === 'function') A.runLabCalcLocal();
    restoreLocalDraft();
    updateChapterPills();
    if (A._pendingOrOAuth) {
      var pend = A._pendingOrOAuth;
      A._pendingOrOAuth = null;
      completeOpenRouterOAuth(pend);
    }
  }

  function showLogin(msg) {
    API.setSession('', '');
    API.setDemoMode(false);
    STATE.me = null;
    STATE.demoRole = 'MEMBER';
    STATE.demoTemplatesInitialized = false;
    if (writingWorkspace) writingWorkspace.reset();
    ['tplJenis', 'tplSaveName', 'tplSaveJson'].forEach(function (id) { $(id).value = ''; });
    if (A.resetGuidelineImport) A.resetGuidelineImport();
    STATE.aiWidget = null;
    STATE.pustaka = []; STATE.templates = []; STATE.lab = []; STATE.bimbingan = []; STATE.users = [];
    STATE.feedback = { total: 0, rataRating: 0, sangatBerminat: 0, berminat: 0, rows: [] };
    ['docEditor', 'inTopic', 'inInstr', 'inDoiLookup', 'gapTopic', 'inMigSource'].forEach(function (id) { if ($(id)) $(id).value = ''; });
    ['coachRecs', 'tplAuditResult', 'labAiOut', 'specOut', 'gapResultBox', 'sidangResultBox', 'sintaResultBox', 'migReportBox'].forEach(function (id) { if ($(id)) $(id).innerHTML = ''; });
    if ($('coachScore')) $('coachScore').textContent = '--/100';
    if ($('coachBar')) $('coachBar').style.width = '0%';
    if ($('coachSummary')) $('coachSummary').textContent = 'Klik tombol di bawah untuk mendiagnosis kelengkapan bab, sitasi, & prioritas revisi.';
    if ($('aiOutputCard')) $('aiOutputCard').hidden = true;
    if ($('aiSetupContainer')) $('aiSetupContainer').innerHTML = '';
    $$('.admin-only').forEach(function (el) { el.hidden = true; });
    $$('.demo-only').forEach(function (el) { el.hidden = true; });
    if ($('topRolePill')) $('topRolePill').hidden = true;
    if ($('autosaveStatus')) $('autosaveStatus').textContent = 'Draf siap';
    setLastDocLink('');
    updateChapterPills('');
    $('appShell').hidden = true;
    $('loginScreen').hidden = false;
    if (msg) toast(msg, 'warn');
  }
  window.onAuthExpired = showLogin;

  /* ==================== LOGIN & GOOGLE OAUTH ==================== */
  $('formLoginDarurat').onsubmit = function (e) {
    e.preventDefault();
    A.runBusy($('btnLoginSubmit'), async function () {
      var r = await API.call('auth.loginDarurat', { username: $('inUser').value.trim(), password: $('inPass').value });
      if (!r.success) { toast(r.message, 'bad'); return; }
      API.setSession(r.data.token, r.data.me.email);
      API.Store.set('bootstrap', r.data.bootstrap);
      $('inPass').value = '';
      toast(r.message, 'ok');
      enterApp(r.data.bootstrap);
    });
  };

  function seedDemoScreens() {
    // 1. Workspace: naskah contoh lengkap + notasi kimia + 1 kalimat kaku siap uji /humanizer
    if ($('docEditor') && !$('docEditor').value.trim()) {
      $('docEditor').value =
        'ABSTRAK\n' +
        'Penelitian ini menyintesis katalis Fe_2O_3/SiO_2 melalui metode impregnasi basah untuk mendegradasi zat warna metilen biru secara fotokatalitik. Optimasi variasi pH (3, 5, 7, dan 9) menunjukkan efisiensi degradasi optimum pada pH 5 sebesar 91,85 ± 0,74% dengan linearitas kurva kalibrasi R^2 = 0,99996 (Sari et al., 2024).\n' +
        'Kata Kunci: fotokatalis, Fe_2O_3/SiO_2, metilen biru, degradasi, One-Way ANOVA\n\n' +
        'BAB 1. PENDAHULUAN\n' +
        'Di era industri yang berkembang pesat, penting untuk dicatat bahwa pengolahan limbah pewarna tekstil merupakan langkah yang sangat krusial dan komprehensif bagi keberlanjutan lingkungan. Limbah metilen biru bersifat stabil dan sulit terurai secara alami (Pratama & Nugroho, 2023).\n\n' +
        'BAB 3. METODOLOGI PENELITIAN\n' +
        '3.2 Preparasi Katalis Fe_2O_3/SiO_2 dan Uji Fotokatalitik\n' +
        'Preparasi katalis dilakukan menggunakan metode impregnasi basah dengan prekursor Fe(NO_3)_3 (kemurnian >=99%, Merck) dan larutan H_2SO_4 0,1 M sebagai pengatur keasaman media, diikuti kalsinasi 500 °C selama 4 jam (Kurniawan & Dewi, 2024). Pengujian dilakukan pada panjang gelombang 664 nm dengan tiga kali ulangan (n = 3).\n\n' +
        'BAB 4. HASIL DAN PEMBAHASAN\n' +
        'Efisiensi degradasi meningkat signifikan dari pH 3 (64,20%) hingga mencapai optimum di pH 5 (91,85%) dan menurun pada pH 9 (54,60%). Uji stabilitas lima siklus pada limbah riil masih menunjukkan efisiensi >82% (Rahmawati et al., 2025).';
      updateEditorStats();
    }
    if ($('inTopic') && !$('inTopic').value) $('inTopic').value = '4.2 Pengaruh pH Media Reaksi terhadap Degradasi Metilen Biru';
    if ($('inInstr') && !$('inInstr').value) $('inInstr').value = 'Bahas optimum di pH 5 (91,85 ± 0,74%, R^2 = 0,99996). Kaitkan dengan muatan permukaan (PZC) Fe_2O_3 dan bandingkan dengan Sari2024 serta Pratama2023.';

    // Research Coach pratinjau langsung
    if ($('coachScore')) $('coachScore').textContent = '84/100';
    if ($('coachBar')) $('coachBar').style.width = '84%';
    if ($('coachSummary')) $('coachSummary').textContent = 'Tahap: Revisi & Sitasi — Struktur Bab 1, 3, 4 rapi dengan notasi kimia tepat. Lengkapi Abstrak bahasa Inggris & merek spektrofotometer UV-Vis.';
    if ($('coachRecs')) {
      $('coachRecs').innerHTML =
        '<div class="rec-row"><span><b>#1</b> Lengkapi merek alat UV-Vis di Bab 3.</span><button class="btn sm" data-jump="TEMPLATE_ANALYZER" type="button">Audit Template</button></div>' +
        '<div class="rec-row"><span><b>#2</b> Periksa kalimat kaku di Bab 1 via /humanizer.</span><button class="btn sm" data-jump="HUMANIZER_ACADEMIC" type="button">Buka Humanizer</button></div>';
    }

    // 1b. Workspace Output AI langsung terlihat (tidak tersembunyi) agar pengguna langsung lihat wujud output ter-render!
    var demoAiDraft =
      '### 4.2 Pengaruh pH Media Reaksi terhadap Degradasi Metilen Biru\n\n' +
      'Efisiensi degradasi fotokatalitik metilen biru oleh katalis **Fe_2O_3/SiO_2** meningkat signifikan dari pH 3 (64,20 ± 0,85%) hingga mencapai nilai optimum pada **pH 5 sebesar 91,85 ± 0,74%** dalam media H_2SO_4 0,1 M (Sari et al., 2024). Linearitas kurva kalibrasi tervalidasi dengan **R^2 = 0,99996** dan presisi sangat baik (RSD <= 1,77%).\n\n' +
      'Pada kondisi terlalu asam (pH < 4), kelebihan ion H^+ memicu tolakan elektrostatik terhadap kation metilen biru sehingga adsorpsi menurun tajam (Pratama & Nugroho, 2023). Penjelasan titik muatan nol permukaan perlu dilengkapi dengan rujukan spesifik [BUTUH REFERENSI: nilai PZC Fe2O3 pada media sulfat].\n\n' +
      'Uji stabilitas siklus ulang menunjukkan katalis tetap mempertahankan efisiensi >82% hingga lima siklus pada limbah tekstil riil (Rahmawati et al., 2025).';
    STATE.lastOutput = demoAiDraft;
    if ($('aiOutputTitle')) $('aiOutputTitle').textContent = 'Contoh Output AI — Draft Terbimbing Bab 4.2 (Siap Sisip / Pratinjau)';
    if ($('aiOutputMeta')) $('aiOutputMeta').textContent = 'Terverifikasi 5 Pustaka · Notasi Kimia Otomatis';
    if ($('aiOutputBody')) {
      $('aiOutputBody').innerHTML = A.renderMd(demoAiDraft) +
        '<p style="font-size:11px;color:var(--muted);font-style:italic;margin-top:8px">Contoh output Mode Demo — klik tombol di bawah untuk menyisipkan ke Editor atau klik <b>Pratinjau Dokumen</b> di atas untuk melihat tampilan lembar ilmiah utuh.</p>';
    }
    if ($('aiOutputCard')) $('aiOutputCard').hidden = false;

    // 1c. Data Lab: contoh Analisis AI & Draf Bab 4 + Analisis Spektrum FTIR langsung tampil
    if ($('labAiOut') && !$('labAiOut').innerHTML) {
      $('labAiOut').innerHTML =
        '<div class="coach-box">' +
          '<div class="row" style="justify-content:space-between"><b>Contoh Rekomendasi Analisis &amp; Draf Bab 4 (SCIENTIFIC_ANALYST)</b><span class="badge b-ok">Layak Analisis</span></div>' +
          '<div style="font-size:12.5px"><b>Uji statistik disarankan:</b> Lanjutkan perbandingan antar pH (muat data <code>LAB-002</code>) dengan One-Way ANOVA + uji lanjut Tukey HSD (α = 0,05).</div>' +
          '<div class="output-body" style="padding:8px 0">' + A.renderMd('### 4.1 Validasi Kurva Kalibrasi UV-Vis (664 nm)\nKurva kalibrasi metilen biru menunjukkan linearitas sangat tinggi dengan **R^2 = 0,99996**, batas deteksi **LOD = 0,1771 mg/L**, batas kuantifikasi **LOQ = 0,5366 mg/L**, serta presisi replikasi n = 3 yang memenuhi kriteria analitik (RSD <= 1,77%) (Sari et al., 2024).') + '</div>' +
        '</div>';
    }
    if ($('specInfo') && !$('specInfo').value) $('specInfo').value = 'FTIR Katalis Fe2O3/SiO2 (4000–400 cm^-1)';
    if ($('specOut') && !$('specOut').innerHTML) {
      $('specOut').innerHTML =
        '<div class="output-body" style="border:1px solid var(--line);border-radius:8px">' +
          A.renderMd('### Pembacaan Awal Puncak Spektrum FTIR (Contoh Demo)\n- **540 cm^-1**: vibrasi regangan ikatan **Fe-O** khas hematit Fe_2O_3 (Kurniawan & Dewi, 2024).\n- **1080 cm^-1**: vibrasi regangan asimetris kerangka **Si-O-Si** penyangga silika.\n- **3420 cm^-1**: vibrasi ulur gugus **-OH** permukaan yang mendukung adsorpsi zat warna.') +
        '</div>';
    }

    // 2. Pustaka: contoh DOI siap klik Cek DOI
    if ($('inDoiLookup') && !$('inDoiLookup').value) $('inDoiLookup').value = '10.1016/j.ijc.2024.108123';

    // 3. Template: contoh teks pedoman
    if ($('tplRawText') && !$('tplRawText').value) {
      $('tplRawText').value = 'Pedoman Penulisan Skripsi FMIPA Kimia:\n- Font: Times New Roman 12 pt, spasi 1,5, margin 4-3-4-3 cm.\n- Abstrak Bahasa Indonesia & Inggris maksimal 250 kata + 3-5 kata kunci.\n- Gaya sitasi ACS, minimal 20 referensi (>=80% terbitan 5 tahun terakhir).';
    }
    // 5. Gap, Sidang & SINTA: contoh hasil langsung tampil agar penguji langsung paham alurnya
    if ($('gapTopic') && !$('gapTopic').value) $('gapTopic').value = 'Stabilitas siklus ulang (reusability) katalis Fe2O3/SiO2 pada limbah pewarna tekstil nyata';
    if ($('gapResultBox') && !$('gapResultBox').innerHTML) {
      $('gapResultBox').innerHTML =
        '<div class="coach-box"><p style="font-size:12px"><b>Ringkasan Peta Literatur (5 Pustaka):</b> Studi Sari2024 dan Pratama2023 fokus pada larutan sintetis, sedangkan Rahmawati2025 mulai menguji limbah tekstil riil hingga 5 siklus.</p>' +
        '<div style="padding-top:6px;border-top:1px dashed var(--line-strong);font-size:12px"><b>Celah Riset Terdeteksi:</b> Pengaruh ion pengganggu (NaCl/surfaktan) pada limbah tekstil riil terhadap regenerasi katalis Fe₂O₃/SiO₂ belum banyak dikaji.<div style="color:var(--primary);margin-top:3px"><b>Saran Rumusan Masalah:</b> Bagaimana ketahanan aktivitas fotokatalitik Fe₂O₃/SiO₂ selama 5 siklus pada matriks limbah tekstil bermuatan ion pengganggu?</div></div></div>';
    }
    if ($('sidangResultBox') && !$('sidangResultBox').innerHTML) {
      $('sidangResultBox').innerHTML =
        '<div class="coach-box"><div class="grid-3">' +
          '<div class="kpi"><span class="k-lbl">Metodologi</span><div class="k-val">89</div></div>' +
          '<div class="kpi"><span class="k-lbl">Bahasa/EYD</span><div class="k-val">91</div></div>' +
          '<div class="kpi"><span class="k-lbl">Kebaruan</span><div class="k-val">84</div></div>' +
        '</div>' +
        '<div style="font-size:12px;padding:7px 9px;background:var(--amber-soft);border:1px solid var(--amber-line);border-radius:6px"><b>Prediksi Pertanyaan Penguji #1 (Metodologi):</b> Mengapa variasi pH dibatasi 3–9 dan bagaimana pengaruh PZC Fe₂O₃ terhadap adsorpsi?<div style="color:var(--ink-2);margin-top:3px"><i>Panduan Jawaban:</i> Jelaskan titik muatan nol (PZC) Fe₂O₃ sekitar pH 6–7 dan kompetisi ion H⁺ pada pH sangat asam.</div></div></div>';
    }
    if ($('sintaResultBox') && !$('sintaResultBox').innerHTML) {
      $('sintaResultBox').innerHTML =
        '<div class="coach-box" style="margin-top:8px">' +
          '<div class="grid-4">' +
            '<div class="kpi hl"><span class="k-lbl">Skor ARJUNA</span><div class="k-val">74/100</div></div>' +
            '<div class="kpi"><span class="k-lbl">Prediksi Level</span><div class="k-val" style="font-size:15px">SINTA 2</div></div>' +
            '<div class="kpi"><span class="k-lbl">Pustaka DOI</span><div class="k-val">80%</div></div>' +
            '<div class="kpi"><span class="k-lbl">Struktur IMRAD</span><div class="k-val">80%</div></div>' +
          '</div>' +
          '<p style="font-size:12px">Contoh evaluasi otomatis berdasarkan naskah Editor &amp; 5 Pustaka Demo. Klik <b>Audit Kesiapan SINTA 1–6</b> kapan saja untuk menilai ulang naskah yang Anda ubah.</p>' +
        '</div>';
    }

    // 7. Migrasi DB (Intip Admin): contoh ID & pratinjau Dry-Run
    if ($('inMigSource') && !$('inMigSource').value) $('inMigSource').value = 'SPREADSHEET_SKRIPSI_LAMA_2025_DEMO';
    if ($('migReportBox') && !$('migReportBox').innerHTML) {
      $('migReportBox').innerHTML = '<div style="font-size:12px;color:var(--ink-2)">Contoh siap uji: klik <b>1. Pindai (Dry-Run)</b> di atas untuk melihat simulasi pencocokan data dari spreadsheet versi lama secara aman (Read-Only).</div>';
    }

    if ($('autosaveStatus')) $('autosaveStatus').textContent = 'Mode Demo (contoh siap ubah)';
    updateChapterPills();
    // Pastikan strip alur uji coba terlihat saat baru masuk Mode Demo
    if ($('demoTourBar')) $('demoTourBar').hidden = false;
  }

  async function startDemoMode() {
    STATE.demoRole = 'MEMBER';
    STATE.aiWidget = null;
    if ($('aiSetupContainer')) $('aiSetupContainer').innerHTML = '';
    API.setDemoMode(true);
    API.setSession('demo-token', 'demo@tim-riset.id');
    var r = await API.call('bootstrap', {});
    toast('Mode Demo (Peserta) aktif — semua menu sudah diisi contoh data siap coba!', 'ok');
    enterApp(r.data);
    seedDemoScreens();
  }
  A.startDemoMode = startDemoMode;
  $('btnDemoMode').onclick = startDemoMode;

  $('btnDemoRoleToggle').onclick = async function () {
    if (!API.isDemoMode()) return;
    STATE.demoRole = STATE.demoRole === 'ADMIN' ? 'MEMBER' : 'ADMIN';
    STATE.aiWidget = null;
    if ($('aiSetupContainer')) $('aiSetupContainer').innerHTML = '';
    var r = await API.call('bootstrap', {});
    if (r && r.success) {
      A.hydrate(r.data);
      if (STATE.demoRole === 'ADMIN') {
        toast('Mode Intip Admin aktif — tambah anggota di Mode Demo tetap khusus Peserta.', 'ok');
      } else {
        toast('Kembali ke tampilan Peserta (tampilan standar pengguna).', 'ok');
      }
      if ($('page-ai').classList.contains('active') && STATE.aiWidget) STATE.aiWidget.muat(STATE.ai);
    }
  };

  $('btnLogout').onclick = async function () {
    if (!API.isDemoMode()) await API.call('auth.logout', {});
    API.Store.clearUser();
    showLogin('Anda telah keluar.');
  };

  function setupGoogleLogin(clientId) {
    if (!clientId) return;
    $('googleBtnWrap').hidden = false;
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = function () {
      if (!window.google || !google.accounts || !google.accounts.id) return;
      google.accounts.id.initialize({
        client_id: clientId,
        callback: async function (resp) {
          var r = await API.call('auth.loginGoogle', { idToken: resp.credential });
          if (!r.success) { toast(r.message, 'bad'); return; }
          API.setSession(r.data.token, r.data.me.email);
          API.Store.set('bootstrap', r.data.bootstrap);
          toast(r.message, 'ok');
          enterApp(r.data.bootstrap);
        }
      });
      google.accounts.id.renderButton($('googleSignInDiv'), { theme: 'outline', size: 'large', width: 320, text: 'signin_with' });
    };
    document.head.appendChild(s);
  }

  /* ==================== NAVIGASI 0ms ==================== */
  $$('.nav-btn').forEach(function (b) { b.onclick = function () { A.navigate(b.dataset.route); }; });
  $$('.sb-tab').forEach(function (b) { b.onclick = function () { A.switchSbTab(b.dataset.sbtab); }; });
  $('topAiChip').onclick = function () { A.navigate('ai'); };
  window.addEventListener('hashchange', function () {
    if (!$('appShell').hidden) A.navigate((location.hash || '').replace(/^#\/?/, '') || 'workspace');
  });

  writingWorkspace = window.WritingWorkspace.mount(function (text) {
    var editor = $('docEditor');
    if (editor.value.trim() && !window.confirm('Workspace sudah berisi draf. Ganti dengan tulisan ini?')) return false;
    editor.value = text;
    $('inTopic').value = '';
    $('wsDocUrl').value = '';
    setLastDocLink('');
    updateEditorStats();
    clearTimeout(_autoSaveTimer);
    saveLocalDraft();
    A.navigate('workspace');
    editor.focus();
    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
    updateEditorStats();
    toast('Tulisan dibuka di Workspace.', 'ok');
    return true;
  });

  ['input', 'keyup', 'mouseup', 'select'].forEach(function (ev) {
    $('docEditor').addEventListener(ev, updateEditorStats);
  });
  $('docEditor').addEventListener('input', scheduleAutoSave);
  window.ScientificEditor.mount($('docEditor'));
  if ($('wsDocUrl')) $('wsDocUrl').addEventListener('input', scheduleAutoSave);
  if ($('inTopic')) $('inTopic').addEventListener('input', scheduleAutoSave);

  if ($('chapterBar')) {
    $('chapterBar').onclick = function (e) {
      var btn = e.target.closest('[data-ch]');
      if (!btn) return;
      var ch = btn.dataset.ch;
      $('chapterBar').querySelectorAll('[data-ch]').forEach(function (b) { b.classList.toggle('active', b === btn); });
      var ta = $('docEditor');
      if (!ta) return;
      if (ch === 'ALL') {
        ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0;
        return;
      }
      var def = CHAPTER_DEFS[ch];
      if (!def) return;
      var val = ta.value || '';
      var m = findChapter(def, val);
      if (m) {
        var idx = m.index;
        var lineEnd = val.indexOf('\n', idx);
        ta.focus();
        ta.setSelectionRange(idx, lineEnd > idx ? lineEnd : idx + m[0].length);
        var beforeLines = val.slice(0, idx).split('\n').length - 1;
        ta.scrollTop = Math.max(0, beforeLines * 22 - 40);
        toast('Melompat ke bagian ' + ch + '.', 'ok');
      } else {
        var sep = val.trim() ? '\n\n' : '';
        var insertAt = val.length + sep.length;
        ta.value = val + sep + def.starter;
        ta.focus();
        ta.setSelectionRange(insertAt, insertAt + def.starter.split('\n')[0].length);
        ta.scrollTop = ta.scrollHeight;
        updateEditorStats();
        scheduleAutoSave();
        toast('Kerangka ' + ch + ' ditambahkan ke Editor.', 'ok');
      }
    };
  }

  /* ==================== WORKSPACE: DOCS, COACH & 12 SKILL ==================== */
  $('btnSampleDoc').onclick = function () {
    $('docEditor').value =
      'BAB 3. METODOLOGI PENELITIAN\n\n' +
      '3.2 Preparasi Katalis Fe_2O_3/SiO_2 dan Uji Fotokatalitik\n' +
      'Preparasi katalis dilakukan menggunakan metode impregnasi basah dengan prekursor Fe(NO_3)_3 (kemurnian >=99%, Merck) dan larutan H_2SO_4 0,1 M sebagai pengatur keasaman media (Sari et al., 2024).\n\n' +
      'Pengujian aktivitas fotokatalitik dilakukan dengan memvariasikan pH larutan (pH 3, 5, 7, dan 9) serta konsentrasi awal metilen biru sebesar 10-50 mg/L di bawah iradiasi UV-Vis pada panjang gelombang 664 nm dengan tiga kali replikasi (Pratama & Nugroho, 2023).';
    updateEditorStats();
    toast('Contoh naskah skripsi Kimia dimuat ke Editor.', 'ok');
  };

  $('btnDocsRead').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('docs.baca', { docId: $('wsDocUrl').value.trim() });
      if (!r.success) { toast(r.message, 'bad'); return; }
      $('docEditor').value = r.data.text || '';
      updateEditorStats();
      toast(r.message, 'ok');
    });
  };

  function renderAcademicDoc(rawText) {
    return A.renderMd(String(rawText || '').split(/\r?\n/).map(function (raw) {
      var t = raw.trim();
      if (/^(ABSTRAK|ABSTRACT|BAB\s+[0-9IVX]+\b|DAFTAR\s+PUSTAKA)/i.test(t)) return '# ' + t;
      if (/^\d+\.\d+\s+/.test(t)) return '### ' + t;
      return raw;
    }).join('\n'));
  }

  function buildLabTableHtml(res) {
    if (!res) return '';
    if (res.regresi && Array.isArray(res.titik)) {
      return '<div class="paper-tbl-wrap"><table class="paper-tbl"><thead><tr><th>Konsentrasi (x)</th><th>R1</th><th>R2</th><th>R3</th><th>Rata-rata ± SD</th><th>RSD (%)</th></tr></thead><tbody>' +
        res.titik.map(function (b) {
          var reps = b.replicates || [];
          return '<tr><td>' + esc(b.x) + '</td><td>' + esc(reps[0] !== undefined ? reps[0] : '-') + '</td><td>' + esc(reps[1] !== undefined ? reps[1] : '-') + '</td><td>' + esc(reps[2] !== undefined ? reps[2] : '-') + '</td><td>' + esc(b.mean) + ' ± ' + esc(b.sd) + '</td><td>' + esc(b.rsdPersen) + '%</td></tr>';
        }).join('') +
        '</tbody></table></div>' +
        '<p style="font-size:13px;font-family:\'Plus Jakarta Sans\',sans-serif;color:#334155"><b>Ringkasan Regresi Eksak:</b> ' + esc(res.regresi.persamaan) + ' · <b>R² = ' + esc(res.regresi.rSquared) + '</b> · LOD = ' + esc(res.regresi.lod) + ' · LOQ = ' + esc(res.regresi.loq) + ' · RSD Maks = ' + esc(res.rsdMaksPersen) + '%</p>';
    }
    if (res.anova && Array.isArray(res.kelompok)) {
      var top = res.kelompokTertinggi ? (' · Tertinggi: <b>' + esc(res.kelompokTertinggi.label) + ' (' + esc(res.kelompokTertinggi.mean) + ')</b>') : '';
      return '<div class="paper-tbl-wrap"><table class="paper-tbl"><thead><tr><th>Perlakuan</th><th>n</th><th>Rata-rata ± SD</th><th>RSD (%)</th></tr></thead><tbody>' +
        res.kelompok.map(function (k) {
          return '<tr><td>' + esc(k.label) + '</td><td>' + esc(k.n) + '</td><td>' + esc(k.mean) + ' ± ' + esc(k.sd) + '</td><td>' + esc(k.rsdPersen) + '%</td></tr>';
        }).join('') +
        '</tbody></table></div>' +
        '<p style="font-size:13px;font-family:\'Plus Jakarta Sans\',sans-serif;color:#334155"><b>Ringkasan One-Way ANOVA:</b> F(' + esc(res.anova.dfBetween) + ', ' + esc(res.anova.dfWithin) + ') = <b>' + esc(res.anova.fStatistik) + '</b>' + top + '</p>';
    }
    return '';
  }

  function formatBibPreview(refs, style) {
    var sorted = (refs || []).slice().sort(function (a, b) {
      return String(a.Penulis || '').localeCompare(String(b.Penulis || ''));
    });
    if (!sorted.length) return '<p style="color:#64748B;font-style:italic">Belum ada referensi di menu Pustaka.</p>';
    return sorted.map(function (r, idx) {
      var doi = r.DOI ? ' <a href="https://doi.org/' + esc(r.DOI) + '" target="_blank" rel="noopener" style="color:#2563EB">https://doi.org/' + esc(r.DOI) + '</a>' : '';
      var num = /IEEE|ACS|Vancouver/i.test(style || '') ? ('[' + (idx + 1) + '] ') : '';
      return '<p class="paper-bib">' + num + esc(r.Penulis || 'Anonim') + ' (' + esc(r.Tahun || 'n.d.') + '). ' + esc(r.Judul || '') + '. <i>' + esc(r.Jurnal_Penerbit || '') + '</i>' + (r.Volume_Issue_Hal ? ', ' + esc(r.Volume_Issue_Hal) : '') + '.' + doi + '</p>';
    }).join('');
  }

  $('selDocType').addEventListener('change', A.renderWorkspaceTemplate);

  function openDocPreview() {
    if (typeof A.runLabCalcLocal === 'function' && !STATE.lastLabResult) A.runLabCalcLocal();
    var tpl = A.workspaceTemplate();
    var st = (window.DocxExport && DocxExport.parseTemplateStyle) ? DocxExport.parseTemplateStyle(tpl) : {
      font: (tpl && tpl.Font) || 'Times New Roman', fontPt: Number(tpl && tpl.Ukuran_Font) || 12,
      spasi: Number(String((tpl && tpl.Spasi) || '1.5').replace(',', '.')) || 1.5,
      margin: { top: 4, bottom: 3, left: 4, right: 3 }, gaya: (tpl && tpl.Gaya_Sitasi) || 'APA 7th',
      nama: (tpl && tpl.Nama_Template) || 'Standar Akademik'
    };
    var gaya = st.gaya;
    var docText = ($('docEditor') && $('docEditor').value.trim()) || '';
    var svgEl = $('labSvgBox') ? $('labSvgBox').querySelector('svg') : null;
    var svgHtml = svgEl ? svgEl.outerHTML : '';
    var coachScore = ($('coachScore') && $('coachScore').textContent) || '--/100';
    var labHtml = buildLabTableHtml(STATE.lastLabResult);
    var labNoteHtml = $('labAiOut') ? $('labAiOut').innerHTML : '';
    var labNotePlain = $('labAiOut') ? ($('labAiOut').innerText || '').trim() : '';
    var labTitleVal = ($('labTitle') && $('labTitle').value) || 'Eksperimen';
    var labCondVal = ($('labCond') && $('labCond').value) || '-';
    var hasAi = !!(STATE.lastOutput && STATE.lastOutput.trim());
    var hasLab = !!labHtml;
    var hasBib = STATE.pustaka.length > 0;

    // Terapkan gaya visual Template Aktif (font, ukuran, spasi, proporsi margin) ke kertas A4
    var fontStack = /arial|calibri|helvetica|sans/i.test(st.font)
      ? ("'" + st.font.replace(/'/g, '') + "', 'Plus Jakarta Sans', Arial, sans-serif")
      : ("'" + st.font.replace(/'/g, '') + "', Georgia, serif");
    var pxSize = Math.round(st.fontPt * 1.25 * 10) / 10;
    var padTop = Math.round(st.margin.top * 9);
    var padBot = Math.round(st.margin.bottom * 9);
    var padLeft = Math.round(st.margin.left * 11);
    var padRight = Math.round(st.margin.right * 11);

    var optsState = { includeAi: hasAi, includeLab: hasLab, includeBib: hasBib };

    var ov = document.createElement('div');
    ov.className = 'overlay doc-preview-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML =
      '<div class="dialog doc-preview-dlg">' +
        '<div class="preview-toolbar">' +
          '<div><b>Pratinjau Dokumen Ilmiah (Output Akhir)</b><div style="font-size:11.5px;color:#CBD5E1">Format otomatis mengikuti Template Aktif · siap unduh Word (.DOCX), PDF, atau kirim Email</div></div>' +
          '<div class="row">' +
            '<button class="btn sm emerald" type="button" data-prev-docx>Unduh .DOCX</button>' +
            '<button class="btn sm primary" type="button" data-prev-print>Cetak / PDF</button>' +
            '<button class="btn sm email-btn" type="button" data-prev-email>✉ Kirim Email</button>' +
            '<button class="btn sm" type="button" data-prev-copy style="background:rgba(255,255,255,0.12);border-color:rgba(255,255,255,0.25);color:#fff">Salin</button>' +
            '<button class="btn sm" type="button" data-close style="background:rgba(255,255,255,0.12);border-color:rgba(255,255,255,0.25);color:#fff" aria-label="Tutup">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="preview-opts">' +
          '<span style="font-weight:700;color:var(--navy)">Sertakan di Output:</span>' +
          '<label class="preview-chk"><input type="checkbox" data-opt="includeAi"' + (optsState.includeAi ? ' checked' : '') + (hasAi ? '' : ' disabled') + '> Draf AI Terbaru</label>' +
          '<label class="preview-chk"><input type="checkbox" data-opt="includeLab"' + (optsState.includeLab ? ' checked' : '') + (hasLab ? '' : ' disabled') + '> Tabel &amp; Grafik Data Lab</label>' +
          '<label class="preview-chk"><input type="checkbox" data-opt="includeBib"' + (optsState.includeBib ? ' checked' : '') + (hasBib ? '' : ' disabled') + '> Daftar Pustaka (' + STATE.pustaka.length + ')</label>' +
          '<span class="mono" style="margin-left:auto;font-size:11px;color:var(--muted)">' + esc(st.font) + ' ' + esc(st.fontPt) + 'pt · Spasi ' + esc(st.spasi) + ' · ' + esc(gaya) + '</span>' +
        '</div>' +
        '<div class="preview-scroll">' +
          '<article class="paper-sheet" id="docPreviewPaper"></article>' +
        '</div>' +
      '</div>';

    var paperEl = ov.querySelector('#docPreviewPaper');
    paperEl.style.fontFamily = fontStack;
    paperEl.style.fontSize = pxSize + 'px';
    paperEl.style.lineHeight = String(st.spasi);
    if (window.innerWidth > 740) {
      paperEl.style.padding = padTop + 'px ' + padRight + 'px ' + padBot + 'px ' + padLeft + 'px';
    }

    function renderPaper() {
      paperEl.innerHTML =
        '<div class="paper-meta">' +
          '<div class="row" style="justify-content:space-between"><b>Template Aktif: ' + esc(st.nama) + '</b><span class="badge b-blue">Sitasi ' + esc(gaya) + '</span></div>' +
          '<div>Format diterapkan: ' + esc(st.font) + ' ' + esc(st.fontPt) + ' pt · Spasi ' + esc(st.spasi) + ' · Margin ' + esc(st.margin.top + '-' + st.margin.bottom + '-' + st.margin.left + '-' + st.margin.right) + ' cm</div>' +
          '<div class="row" style="gap:8px;margin-top:2px">' +
            '<span class="badge b-ok">Research Coach: ' + esc(coachScore) + '</span>' +
            '<span class="badge b-blue">Pustaka Terverifikasi: ' + STATE.pustaka.length + ' sumber</span>' +
            (STATE.lab.length ? '<span class="badge b-gray">Data Lab: ' + STATE.lab.length + ' eksperimen</span>' : '') +
          '</div>' +
        '</div>' +
        (docText ? renderAcademicDoc(docText) : '<p style="color:#64748B;font-style:italic">Editor naskah masih kosong. Tulis naskah atau muat contoh di Workspace.</p>') +
        (optsState.includeAi && hasAi ? (
          '<div class="paper-sec-title">Output Draf AI Terbaru (Siap Disisipkan ke Naskah)</div>' +
          '<div style="background:#F8FAFC;border:1px dashed #93C5FD;border-radius:6px;padding:12px 14px">' + A.renderMd(STATE.lastOutput) + '</div>'
        ) : '') +
        (optsState.includeLab && hasLab ? (
          '<div class="paper-sec-title">Lampiran Hasil Hitung Eksak &amp; Analisis Data Lab — ' + esc(labTitleVal) + '</div>' +
          '<p style="font-size:13px;font-family:\'Plus Jakarta Sans\',sans-serif;color:#475569;margin-bottom:6px">Kondisi: ' + esc(labCondVal) + '</p>' +
          labHtml +
          (svgHtml ? '<div class="paper-chart">' + svgHtml + '</div>' : '') +
          (labNoteHtml ? '<div style="margin-top:10px;font-family:\'Plus Jakarta Sans\',sans-serif;font-size:13px">' + labNoteHtml + '</div>' : '')
        ) : '') +
        (optsState.includeBib ? (
          '<div class="paper-sec-title">Daftar Pustaka Otomatis (' + esc(gaya) + ' · ' + STATE.pustaka.length + ' Referensi Terverifikasi)</div>' +
          formatBibPreview(STATE.pustaka, gaya)
        ) : '') +
        '<p style="margin-top:22px;padding-top:10px;border-top:1px solid #E2E8F0;font-family:\'Plus Jakarta Sans\',sans-serif;font-size:11px;color:#64748B;font-style:italic">Pratinjau dibuat oleh AI Academic Workspace — seluruh angka lab dihitung deterministik, rumus kimia &amp; sitasi wajib diverifikasi ulang oleh penulis dan dosen pembimbing.</p>';
    }
    renderPaper();

    ov.querySelectorAll('[data-opt]').forEach(function (chk) {
      chk.onchange = function () {
        optsState[chk.dataset.opt] = chk.checked;
        renderPaper();
      };
    });

    function tutup() {
      document.removeEventListener('keydown', onEsc);
      if (ov.parentNode) ov.parentNode.removeChild(ov);
    }
    function onEsc(ev) { if (ev.key === 'Escape') tutup(); }
    document.addEventListener('keydown', onEsc);
    ov.onclick = function (ev) {
      if (ev.target === ov || ev.target.closest('[data-close]')) tutup();
    };
    ov.querySelector('[data-prev-docx]').onclick = async function () {
      if (!window.DocxExport) { toast('Modul ekspor Word belum siap.', 'bad'); return; }
      var btn = this;
      btn.disabled = true;
      var oldLbl = btn.textContent;
      btn.textContent = 'Menyiapkan .DOCX...';
      try {
        var titleVal = ($('inTopic') && $('inTopic').value.trim()) || 'Naskah_Ilmiah';
        var info = await DocxExport.downloadDocx({
          docText: docText,
          aiDraft: STATE.lastOutput || '',
          includeAi: optsState.includeAi,
          includeLab: optsState.includeLab,
          includeBib: optsState.includeBib,
          labTitle: labTitleVal,
          labCond: labCondVal,
          labResult: STATE.lastLabResult,
          labAnalysisText: labNotePlain,
          svgEl: svgEl,
          pustaka: STATE.pustaka,
          template: tpl
        }, titleVal);
        toast('File Word "' + info.filename + '" berhasil diunduh (' + Math.round(info.size / 1024) + ' KB' + (info.hasChart ? ' + Grafik' : '') + ').', 'ok');
      } catch (err) {
        toast('Gagal membuat .DOCX: ' + err.message, 'bad');
      } finally {
        btn.disabled = false;
        btn.textContent = oldLbl;
      }
    };
    ov.querySelector('[data-prev-print]').onclick = function () { window.print(); };
    ov.querySelector('[data-prev-copy]').onclick = function () {
      var plain = (paperEl && paperEl.innerText) || docText;
      navigator.clipboard.writeText(plain).then(function () { toast('Seluruh naskah & bagian terpilih disalin.', 'ok'); });
    };
    function uint8ToBase64(bytes) {
      var chunks = [];
      for (var i = 0; i < bytes.length; i += 0x8000) {
        chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
      }
      return btoa(chunks.join(''));
    }

    function openEmailModal() {
      var isDemo = API.isDemoMode();
      var titleVal = ($('inTopic') && $('inTopic').value.trim()) || 'Draf Karya Ilmiah';
      var savedTo = '';
      try { savedTo = localStorage.getItem('acw:last_email_to') || ''; } catch (e) { }
      var defaultTo = isDemo ? 'pembimbing@kampus.ac.id' : (savedTo || (STATE.me && STATE.me.email) || '');
      var defaultSubj = '[Draf Bimbingan] ' + titleVal;
      var defaultMsg =
        'Yth. Bapak/Ibu Dosen Pembimbing,\n\n' +
        'Berikut saya kirimkan draf naskah ilmiah terbaru (' + st.nama + ', sitasi ' + gaya + ') beserta hasil analisis untuk mohon koreksi dan arahan.\n\n' +
        'Terima kasih atas bimbingannya.';
      var excerptRaw = ((paperEl && paperEl.innerText) || docText || '').trim();

      var emOv = document.createElement('div');
      emOv.className = 'overlay email-dlg-ov';
      emOv.style.zIndex = '120';
      emOv.setAttribute('role', 'dialog');
      emOv.setAttribute('aria-modal', 'true');
      emOv.innerHTML =
        '<div class="dialog" style="width:min(540px,100%)">' +
          '<div class="row" style="justify-content:space-between;align-items:flex-start">' +
            '<div><h3 style="margin:0;font-size:16px;color:var(--navy)">✉ Kirim Dokumen via Email</h3>' +
            '<div style="font-size:12px;color:var(--muted);margin-top:2px">Kirim draf bimbingan ke Dosen Pembimbing, rekan tim, atau email Anda</div></div>' +
            '<button class="btn sm" type="button" data-em-close aria-label="Tutup">✕</button>' +
          '</div>' +
          (isDemo
            ? '<div style="padding:9px 11px;border-radius:8px;background:var(--amber-soft);border:1px solid var(--amber-line);font-size:12px;color:var(--ink-2)"><b>Mode Demo (Hybrid Aman):</b> Kirim langsung dengan lampiran otomatis via server aktif di versi Live (login tim). Di Mode Demo, klik <b>Buka di Gmail</b> di bawah — subjek, pesan, &amp; file <code>.DOCX</code> siap lampir langsung disiapkan!</div>'
            : '<div style="padding:9px 11px;border-radius:8px;background:var(--ok-soft);border:1px solid var(--ok-line);font-size:12px;color:var(--ink-2)"><b>Mode Live (MailApp):</b> Klik <b>Kirim Langsung</b> untuk mengirim email resmi beserta <b>lampiran .DOCX otomatis</b> (batas aman 10 email/hari per akun).</div>') +
          '<div class="field"><label for="emTo">Email Tujuan (bisa 1–3 alamat, pisahkan koma)</label>' +
            '<input class="input" id="emTo" type="email" multiple value="' + esc(defaultTo) + '" placeholder="pembimbing@kampus.ac.id"></div>' +
          '<div class="field"><label for="emSubj">Subjek Email</label>' +
            '<input class="input" id="emSubj" value="' + esc(defaultSubj) + '"></div>' +
          '<div class="field"><label for="emMsg">Catatan Pengantar</label>' +
            '<textarea class="textarea" id="emMsg" rows="4">' + esc(defaultMsg) + '</textarea></div>' +
          '<div style="display:grid;gap:6px;font-size:12.5px">' +
            '<label class="preview-chk"><input type="checkbox" id="emAttachDocx" checked> Lampirkan file Word (.DOCX) lengkap dengan rumus kimia, tabel &amp; grafik</label>' +
            '<label class="preview-chk"><input type="checkbox" id="emIncludeExcerpt" checked> Sertakan ringkasan isi naskah di badan email</label>' +
          '</div>' +
          '<div id="emStatusMsg" style="font-size:12px" hidden></div>' +
          '<div class="row" style="justify-content:flex-end;gap:8px;margin-top:4px">' +
            (isDemo
              ? '<button class="btn sm" type="button" id="btnEmailMailto">Aplikasi Email (mailto:)</button>' +
                '<button class="btn sm emerald" type="button" id="btnEmailGmail">Buka di Gmail (+ Siapkan .DOCX)</button>'
              : '<button class="btn sm" type="button" id="btnEmailGmail">Buka di Gmail</button>' +
                '<button class="btn sm emerald" type="button" id="btnEmailSendLive">Kirim Langsung (+ Lampiran .DOCX)</button>') +
          '</div>' +
        '</div>';

      function closeEm() {
        document.removeEventListener('keydown', onEmEsc);
        if (emOv.parentNode) emOv.parentNode.removeChild(emOv);
      }
      function onEmEsc(ev) { if (ev.key === 'Escape') { ev.stopPropagation(); closeEm(); } }
      document.addEventListener('keydown', onEmEsc);
      emOv.onclick = function (ev) { if (ev.target === emOv || ev.target.closest('[data-em-close]')) closeEm(); };

      function buildDocxPayload() {
        return {
          docText: docText,
          aiDraft: STATE.lastOutput || '',
          includeAi: optsState.includeAi,
          includeLab: optsState.includeLab,
          includeBib: optsState.includeBib,
          labTitle: labTitleVal,
          labCond: labCondVal,
          labResult: STATE.lastLabResult,
          labAnalysisText: labNotePlain,
          svgEl: svgEl,
          pustaka: STATE.pustaka,
          template: tpl
        };
      }

      async function openCompose(mode) {
        var to = emOv.querySelector('#emTo').value.trim();
        var subj = emOv.querySelector('#emSubj').value.trim() || defaultSubj;
        var msg = emOv.querySelector('#emMsg').value.trim();
        var wantDocx = emOv.querySelector('#emAttachDocx').checked;
        var wantEx = emOv.querySelector('#emIncludeExcerpt').checked;
        var bodyTxt = msg + (wantEx ? ('\n\n--- RINGKASAN NASKAH ---\n' + excerptRaw.slice(0, 1400)) : '');
        if (wantDocx && window.DocxExport) {
          await DocxExport.downloadDocx(buildDocxPayload(), titleVal);
          bodyTxt += '\n\n(Catatan: Silakan lampirkan file .DOCX yang baru terunduh ke email ini.)';
        }
        var url = mode === 'mailto'
          ? ('mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(bodyTxt))
          : ('https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to) + '&su=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(bodyTxt));
        window.open(url, '_blank', 'noopener');
        toast(wantDocx ? 'File .DOCX diunduh & jendela email dibuka dengan isi terisi otomatis!' : 'Jendela email dibuka dengan subjek & pesan terisi otomatis!', 'ok');
      }

      var btnGm = emOv.querySelector('#btnEmailGmail');
      if (btnGm) btnGm.onclick = function () { openCompose('gmail'); };
      var btnMt = emOv.querySelector('#btnEmailMailto');
      if (btnMt) btnMt.onclick = function () { openCompose('mailto'); };

      var btnLive = emOv.querySelector('#btnEmailSendLive');
      if (btnLive) {
        btnLive.onclick = function () {
          var to = emOv.querySelector('#emTo').value.trim();
          var subj = emOv.querySelector('#emSubj').value.trim();
          var msg = emOv.querySelector('#emMsg').value.trim();
          var wantDocx = emOv.querySelector('#emAttachDocx').checked;
          var wantEx = emOv.querySelector('#emIncludeExcerpt').checked;
          if (!to) { toast('Masukkan alamat email tujuan terlebih dahulu.', 'warn'); return; }
          var statEl = emOv.querySelector('#emStatusMsg');
          A.runBusy(btnLive, async function () {
            var docxBase64 = '', filename = '';
            if (wantDocx && window.DocxExport) {
              var dxOpts = buildDocxPayload();
              if (dxOpts.includeLab && dxOpts.svgEl) dxOpts.chartPng = await DocxExport.svgToPngBytes(dxOpts.svgEl);
              var bytes = DocxExport.buildDocxBytes(dxOpts);
              docxBase64 = uint8ToBase64(bytes);
              filename = (titleVal.replace(/[^A-Za-z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Naskah_Ilmiah') + '.docx';
            }
            var r = await API.call('docs.email', {
              to: to,
              subject: subj,
              message: msg,
              excerpt: wantEx ? excerptRaw.slice(0, 4000) : '',
              filename: filename,
              docxBase64: docxBase64
            }, { reqId: 'mail_' + Date.now() });
            if (!r.success) {
              if (statEl) {
                statEl.hidden = false;
                statEl.style.color = 'var(--bad)';
                statEl.textContent = r.message || 'Gagal mengirim email.';
              }
              toast(r.message || 'Gagal mengirim email.', 'bad');
              return;
            }
            try { localStorage.setItem('acw:last_email_to', to); } catch (e) { }
            toast(r.message, 'ok');
            closeEm();
          });
        };
      }
      document.body.appendChild(emOv);
    }

    ov.querySelector('[data-prev-email]').onclick = openEmailModal;
    document.body.appendChild(ov);
  }
  A.openDocPreview = openDocPreview;

  if ($('btnDocPreview')) $('btnDocPreview').onclick = openDocPreview;

  $('btnDocsExport').onclick = function () {
    if (API.isDemoMode()) {
      openDocPreview();
      toast('Mode Demo: menampilkan Pratinjau Dokumen siap unduh .DOCX & cetak PDF!', 'ok');
      return;
    }
    var tpl = A.workspaceTemplate();
    A.runBusy(this, async function () {
      var r = await API.call('docs.ekspor', {
        docId: $('wsDocUrl').value.trim(),
        content: $('docEditor').value,
        title: $('inTopic').value.trim() || 'Draf Karya Ilmiah',
        includeBib: STATE.pustaka.length > 0,
        bibStyle: (tpl && tpl.Gaya_Sitasi) || 'APA 7th',
        template: tpl
      });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var docUrl = (r.data && r.data.url) || '';
      $('wsDocUrl').value = docUrl || (r.data && r.data.docId) || '';
      setLastDocLink(docUrl);
      saveLocalDraft();
      toast(r.message, 'ok');
    });
  };

  $('btnSlidesCreate').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('slides.buat', { text: $('docEditor').value, title: $('inTopic').value.trim() || 'Slide Seminar' });
      if (!r.success) { toast(r.message, 'bad'); return; }
      toast(r.message, 'ok');
      if (r.data && r.data.url) window.open(r.data.url, '_blank', 'noopener');
    });
  };

  $('btnRunCoach').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('coach.diagnosa', {
        text: $('docEditor').value, docId: $('wsDocUrl').value.trim(),
        docType: $('selDocType').value, discipline: $('selDiscipline').value
      });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var dg = (r.data && r.data.diagnosa) || {};
      var sc = Number(dg.skor_kesehatan) || 0;
      $('coachScore').textContent = sc + '/100';
      $('coachBar').style.width = Math.min(100, Math.max(0, sc)) + '%';
      $('coachSummary').textContent = (dg.tahap_naskah ? '[' + dg.tahap_naskah + '] ' : '') + (dg.ringkasan_2_kalimat || '');
      $('coachRecs').innerHTML = (dg.rekomendasi_aksi || []).slice(0, 4).map(function (rc) {
        return '<div class="rec-row"><span>' + esc(rc.masalah) + '</span><button class="btn sm" data-jump="' + esc(rc.target_skill_id) + '">' + esc(rc.label_tombol || 'Buka') + '</button></div>';
      }).join('');
      toast('Diagnosis Research Coach selesai.', 'ok');
    });
  };

  $('coachRecs').onclick = function (e) {
    var b = e.target.closest('[data-jump]'); if (!b) return;
    var id = b.dataset.jump;
    if (id === 'TEMPLATE_ANALYZER') A.navigate('template');
    else if (id === 'CITATION_AUDITOR') { A.switchSbTab('sitasi'); $('btnAuditSitasi').click(); }
    else if (id === 'SCIENTIFIC_ANALYST') A.navigate('lab');
    else if (id === 'REVIEWER_3AGENT') A.navigate('riset');
    else if (id === 'EDITOR_EYD') { A.switchSbTab('edit'); $('btnCheckEyd').click(); }
    else if (id === 'SINTA_AUDITOR') { A.navigate('riset'); $('btnRunSinta').click(); }
    else if (id === 'HUMANIZER_ACADEMIC') { A.switchSbTab('edit'); $('btnScanAi').click(); }
    else A.switchSbTab('tulis');
  };

  async function runSkill(btn, skillId, payload, title) {
    await A.runBusy(btn, async function () {
      var r = await API.call('skill.run', Object.assign({ skillId: skillId }, payload));
      if (!r.success) { toast(r.message, 'bad'); return; }
      A.showOutput(title, r.data.teks, (r.data.penyedia || '') + ' · ' + (r.data.ms || 0) + ' ms');
      toast(r.message || 'Selesai!', 'ok');
    });
  }

  $('btnOutline').onclick = function () {
    var topic = $('inTopic').value.trim();
    if (!topic) { toast('Isi Topik / Judul Penelitian dulu.', 'warn'); $('inTopic').focus(); return; }
    runSkill(this, 'OUTLINE_PLANNER', {
      topic: topic, docType: $('selDocType').value, discipline: $('selDiscipline').value,
      notes: $('inInstr').value, context: $('chkUseCtx').checked ? $('docEditor').value.slice(0, 12000) : ''
    }, 'Kerangka: ' + topic);
  };

  $('btnDraft').onclick = function () {
    var title = $('inTopic').value.trim() || getSelectedInEditor();
    if (!title) { toast('Isi Judul Sub-Bab atau blok judul pada Editor.', 'warn'); $('inTopic').focus(); return; }
    runSkill(this, 'GUIDED_DRAFTER', {
      title: title, instructions: $('inInstr').value, discipline: $('selDiscipline').value,
      useLibrary: $('chkUseLib').checked, context: $('chkUseCtx').checked ? $('docEditor').value.slice(0, 20000) : ''
    }, 'Draft Terbimbing: ' + title);
  };

  $('btnParaphrase').onclick = function () {
    var sel = getSelectedInEditor();
    if (sel.length < 20) { toast('Blok teks minimal 20 karakter pada Editor terlebih dahulu.', 'warn'); return; }
    runSkill(this, 'PARAPHRASER', { text: sel, mode: $('selParaMode').value }, 'Parafrase (' + $('selParaMode').value + ')');
  };

  $('btnTranslate').onclick = function () {
    var sel = getSelectedInEditor();
    if (!sel) { toast('Blok teks pada Editor yang ingin diterjemahkan.', 'warn'); return; }
    runSkill(this, 'TRANSLATOR_SCI', { text: sel, direction: $('selTransDir').value }, 'Terjemahan (' + $('selTransDir').value + ')');
  };

  $('btnCheckEyd').onclick = function () {
    var txt = A.getSelectedInEditor() || $('docEditor').value.trim();
    if (txt.length < 20) { toast('Masukkan teks di Editor minimal 20 karakter.', 'warn'); return; }
    runSkill(this, 'EDITOR_EYD', { text: txt, scope: getSelectedInEditor() ? 'Teks Terblok' : 'Naskah Penuh' }, 'Audit EYD V & Konsistensi');
  };

  $('btnAbstract').onclick = function () {
    var txt = $('docEditor').value.trim();
    if (txt.length < 100) { toast('Masukkan naskah minimal 100 karakter di Editor.', 'warn'); return; }
    runSkill(this, 'ABSTRACT_BUILDER', { text: txt }, 'Abstrak ID & EN + Keywords');
  };

  $('btnFormatCite').onclick = function () {
    var raw = $('inRawRefs').value.trim();
    if (!raw) { toast('Tempel DOI atau referensi mentah terlebih dahulu.', 'warn'); return; }
    runSkill(this, 'CITATION_HELPER', { rawRefs: raw, style: $('selCiteStyle').value }, 'Sitasi ' + $('selCiteStyle').value);
  };

  $('btnAuditSitasi').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('ref.auditSitasi', { text: $('docEditor').value });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var d = r.data;
      var md = '### Laporan Citation Auditor\n' +
        '- Total Sitasi Unik di Naskah: **' + d.totalSitasiUnik + '**\n' +
        '- Cocok dengan Pustaka: **' + d.terverifikasi.length + '**\n' +
        '- Sitasi Yatim (belum ada di Pustaka): **' + d.sitasiYatimBelumDiPustaka.length + '**\n' +
        (d.sitasiYatimBelumDiPustaka.length ? '\n### Sitasi Perlu Ditambahkan ke Pustaka\n' + d.sitasiYatimBelumDiPustaka.map(function (x) { return '- `' + x + '` [CEK: belum di Pustaka]'; }).join('\n') : '') +
        (d.pustakaBelumDisitasi.length ? '\n\n### Pustaka Belum Disitasi di Naskah\n' + d.pustakaBelumDisitasi.map(function (x) { return '- ' + x; }).join('\n') : '');
      A.showOutput('Citation Auditor', md, 'Deterministik');
      toast(r.message, d.sitasiYatimBelumDiPustaka.length ? 'warn' : 'ok');
    });
  };

  $('btnSyncBibDocs').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('docs.sinkronBib', { docId: $('wsDocUrl').value.trim(), style: $('selCiteStyle').value });
      toast(r.message, r.success ? 'ok' : 'bad');
    });
  };

  /* ==================== OUTPUT ACTION BAR & RIWAYAT ==================== */
  $('btnHideOutput').onclick = function () { $('aiOutputCard').hidden = true; };
  $('btnInsertCursor').onclick = function () {
    var ta = $('docEditor'), pos = STATE.lastSelStart || ta.value.length;
    ta.value = ta.value.slice(0, pos) + STATE.lastOutput + ta.value.slice(pos);
    updateEditorStats(); toast('Disisipkan pada posisi kursor.', 'ok');
  };
  $('btnReplaceSel').onclick = function () {
    var ta = $('docEditor');
    if (STATE.lastSelEnd <= STATE.lastSelStart) { toast('Tidak ada teks terblok di Editor. Gunakan Sisipkan.', 'warn'); return; }
    ta.value = ta.value.slice(0, STATE.lastSelStart) + STATE.lastOutput + ta.value.slice(STATE.lastSelEnd);
    updateEditorStats(); toast('Teks terblok berhasil diganti tanpa merusak paragraf lain.', 'ok');
  };
  $('btnAppendDoc').onclick = function () {
    var ta = $('docEditor');
    ta.value = (ta.value ? ta.value + '\n\n' : '') + STATE.lastOutput;
    updateEditorStats(); toast('Ditambahkan ke akhir naskah.', 'ok');
  };
  $('btnCopyOut').onclick = function () {
    if (navigator.clipboard) navigator.clipboard.writeText(STATE.lastOutput).then(function () { toast('Hasil tersalin ke clipboard.', 'ok'); });
  };
  $('btnExportOutDocs').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('docs.ekspor', { docId: $('wsDocUrl').value.trim(), content: STATE.lastOutput, title: $('aiOutputTitle').textContent });
      toast(r.message, r.success ? 'ok' : 'bad');
    });
  };
  $('btnClearHistory').onclick = function () {
    localStorage.removeItem('acw:hist'); A.renderHistory(); toast('Riwayat lokal dibersihkan.', 'ok');
  };
  $('historyList').onclick = function (e) {
    var b = e.target.closest('[data-openhist]'); if (!b) return;
    var list = JSON.parse(localStorage.getItem('acw:hist') || '[]'), item = list[+b.dataset.openhist];
    if (item) { STATE.lastOutput = item.text; $('aiOutputTitle').textContent = item.title; $('aiOutputBody').innerHTML = A.renderMd(item.text); $('aiOutputCard').hidden = false; }
  };

  A.updateEditorStats = updateEditorStats;
  A.enterApp = enterApp;
  A.showLogin = showLogin;
  A.setupGoogleLogin = setupGoogleLogin;
  A.getSelectedInEditor = getSelectedInEditor;
})();

/* ==================== PART 3: PUSTAKA, TEMPLATE, LAB, GAP, MIGRASI, ADMIN ==================== */
(function () {
  'use strict';
  var A = window.__ACW;
  var $ = A.$, esc = A.esc, STATE = A.STATE, toast = A.toast;

  /* ==================== PUSTAKA REFERENSI ==================== */
  var _refTimer = null;
  $('refSearch').oninput = function () { clearTimeout(_refTimer); _refTimer = setTimeout(A.renderRefs, 250); };

  $('btnDoiLookup').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('ref.lookupDoi', { doi: $('inDoiLookup').value.trim() });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var m = r.data;
      $('doiPreview').innerHTML = '<div class="card" style="background:var(--bg);padding:10px 12px;display:grid;gap:6px">' +
        '<div><span class="tag-mono">' + esc(m.CiteKey) + '</span> <b>' + esc(m.Judul) + '</b></div>' +
        '<div style="font-size:12px;color:var(--ink-2)">' + esc(m.Penulis) + ' (' + esc(m.Tahun) + ') · ' + esc(m.Jurnal_Penerbit) + '</div>' +
        '<button class="btn sm primary" id="btnSaveCrRef">Simpan ke Pustaka</button></div>';
      $('btnSaveCrRef').onclick = async function () {
        var rs = await A.writeSync('ref.simpan', m);
        toast(rs.message, rs.success ? 'ok' : 'bad');
        if (rs.success) $('doiPreview').innerHTML = '';
      };
    });
  };

  $('btnSearchOA').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('ref.searchOpenAlex', { query: $('inOpenAlex').value.trim() });
      if (!r.success) { toast(r.message, 'bad'); return; }
      window.__oaItems = r.data || [];
      $('oaResults').innerHTML = window.__oaItems.map(function (it, idx) {
        return '<div class="card" style="padding:8px 10px;background:var(--bg);display:flex;justify-content:space-between;gap:8px;align-items:center">' +
          '<div style="font-size:12px"><b>' + esc(it.Judul) + '</b><div style="color:var(--ink-2)">' + esc(it.Penulis) + ' (' + esc(it.Tahun) + ') · Sitasi: ' + (it.sitasi || 0) + '</div></div>' +
          '<button class="btn sm primary" data-saveoa="' + idx + '">Simpan</button></div>';
      }).join('');
    });
  };

  $('oaResults').onclick = async function (e) {
    var b = e.target.closest('[data-saveoa]'); if (!b) return;
    var it = (window.__oaItems || [])[+b.dataset.saveoa]; if (!it) return;
    b.disabled = true;
    var rs = await A.writeSync('ref.simpan', it);
    toast(rs.message, rs.success ? 'ok' : 'bad');
  };

  $('btnAddRefManual').onclick = async function () {
    var judul = prompt('Judul artikel/buku:'); if (!judul) return;
    var penulis = prompt('Penulis (mis. Sari, D., & Pratama, R.):') || 'Anonim';
    var tahun = prompt('Tahun terbit:', '2025') || 'n.d.';
    var jurnal = prompt('Nama Jurnal / Penerbit:') || '';
    var rs = await A.writeSync('ref.simpan', { Judul: judul, Penulis: penulis, Tahun: tahun, Jurnal_Penerbit: jurnal, Status_Verifikasi: 'Manual' });
    toast(rs.message, rs.success ? 'ok' : 'bad');
  };

  $('btnGenBibPreview').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('ref.formatBib', { style: $('selCiteStyle').value });
      if (!r.success) { toast(r.message, 'bad'); return; }
      A.navigate('workspace');
      A.showOutput('Daftar Pustaka (' + r.data.style + ')', r.data.markdown, r.data.count + ' entri');
    });
  };

  $('refTableBody').onclick = async function (e) {
    var ins = e.target.closest('[data-insref]');
    if (ins) {
      var ta = $('docEditor'); ta.value += ' [' + ins.dataset.insref + ']';
      A.updateEditorStats(); toast('Sitasi [' + ins.dataset.insref + '] ditambahkan ke Editor.', 'ok'); return;
    }
    var del = e.target.closest('[data-delref]');
    if (del && confirm('Hapus referensi ini dari Pustaka?')) {
      var r = await A.writeSync('ref.hapus', { id: del.dataset.delref });
      toast(r.message, r.success ? 'ok' : 'bad');
    }
  };

  /* ==================== TEMPLATE ANALYZER ==================== */
  var tplRevision = 0, auditRevision = 0, tplEditing = null;

  function invalidateTplReview() {
    tplRevision++;
    tplEditing = null;
    $('tplExtractStatus').textContent = '';
    $('tplExtractBox').hidden = true;
    $('tplAdvanced').open = false;
    $('tplRuleReview').textContent = '';
  }

  function renderTplReview(prof) {
    var fisik = prof.format_fisik || {}, sitasi = prof.aturan_sitasi || {};
    var abstrak = prof.batas_abstrak_kata, margin = fisik.margin_cm;
    function label(value) { return value == null || value === '' ? 'Tidak disebutkan' : esc(value); }
    function items(values) { return Array.isArray(values) ? values.filter(Boolean).map(esc).join('; ') : ''; }
    var marginReview = typeof margin === 'string' ? label(margin) : ['atas', 'bawah', 'kiri', 'kanan'].map(function (side) {
      return side + ': ' + label(margin && margin[side]);
    }).join(' · ');
    var batas = abstrak && typeof abstrak === 'object'
      ? 'Min: ' + label(abstrak.min) + ' · Maks: ' + label(abstrak.max)
      : label(abstrak);
    var sections = Array.isArray(prof.struktur_bab_wajib) ? prof.struktur_bab_wajib.filter(function (part) { return part && part.bab; }) : [];
    var structure = sections.map(function (part) {
      var sub = items(part.subbab_wajib), requirements = items(part.syarat_isi_khusus);
      return '<li><b>' + esc(part.bab) + '</b>' + (sub ? ' — ' + sub : '') + (requirements ? '<br>' + requirements : '') + '</li>';
    }).join('');
    var notes = items(prof.catatan_penting);
    $('tplRuleReview').innerHTML =
      '<div><b>Jenis:</b> ' + label(prof.jenis_dokumen) + '</div>' +
      '<div><b>Kertas:</b> ' + label(fisik.kertas) + '</div>' +
      '<div><b>Font:</b> ' + label(fisik.font) + ' · <b>Ukuran (pt):</b> ' + label(fisik.ukuran_font_pt || fisik.ukuran_pt) + ' · <b>Spasi:</b> ' + label(fisik.spasi) + '</div>' +
      '<div><b>Margin (cm):</b> ' + marginReview + '</div>' +
      '<div><b>Gaya sitasi:</b> ' + label(sitasi.gaya) + ' · <b>Min. referensi:</b> ' + label(sitasi.min_jumlah_referensi) + '</div>' +
      '<div><b>Batas kata abstrak:</b> ' + batas + '</div>' +
      '<div><b>Struktur wajib:</b> ' + (structure ? '<ul style="padding-left:20px">' + structure + '</ul>' : 'Tidak disebutkan') + '</div>' +
      (notes ? '<div><b>Catatan:</b> ' + notes + '</div>' : '');
  }

  function getTplReviewProfile() {
    var prof = JSON.parse($('tplSaveJson').value);
    if (!prof || typeof prof !== 'object' || Array.isArray(prof)) throw new Error('Profil harus berupa objek.');
    prof.jenis_dokumen = $('tplSaveJenis').value;
    return prof;
  }

  var guidelineImport = window.GuidelineImport.mount(invalidateTplReview);
  A.resetGuidelineImport = function () {
    guidelineImport.reset();
    $('tplAuditJenis').value = '';
    clearTplAudit();
  };
  $('tplJenis').onchange = invalidateTplReview;
  $('tplSaveJson').onchange = function () {
    try { renderTplReview(getTplReviewProfile()); }
    catch (e) { $('tplRuleReview').textContent = 'Periksa profil aturan: JSON belum valid.'; }
  };
  $('tplSaveJenis').onchange = $('tplSaveJson').onchange;
  $('btnCancelTpl').onclick = invalidateTplReview;

  $('btnExtractTpl').onclick = function () {
    return A.runBusy(this, async function () {
      var jenis = $('tplJenis').value;
      var status = $('tplExtractStatus');
      if (!jenis) { $('tplJenis').focus(); status.textContent = 'Pilih jenis tulisan terlebih dahulu.'; return; }
      var input;
      try { input = guidelineImport.getInput(); }
      catch (err) { status.textContent = err.message; return; }
      var payload = { text: input.text, nama: input.nama || 'Pedoman ' + jenis, jenisDokumen: jenis };
      invalidateTplReview();
      var revision = tplRevision;
      status.textContent = 'Sedang mengekstrak aturan dari teks pedoman...';
      var r;
      try { r = await API.call('tpl.ekstrak', payload); }
      catch (err) {
        if (revision === tplRevision) status.textContent = 'Permintaan tidak selesai. Periksa koneksi dan coba lagi.';
        return;
      }
      if (revision !== tplRevision) return;
      if (!r.success) { status.textContent = r.message || 'AI tidak dapat mengekstrak aturan. Coba lagi.'; return; }
      var prof = r.data && r.data.profil;
      if (!prof || typeof prof !== 'object' || Array.isArray(prof)) { status.textContent = 'Hasil ekstraksi belum bisa dibaca. Coba bagian teks yang lebih pendek.'; return; }
      prof.jenis_dokumen = jenis;
      $('tplReviewTitle').textContent = 'Periksa hasil ekstraksi';
      $('tplSaveName').value = prof.nama_template || payload.nama;
      $('tplSaveJenis').value = jenis;
      $('tplSaveJson').value = JSON.stringify(prof, null, 2);
      $('btnSaveTplOnly').textContent = 'Simpan Nonaktif';
      renderTplReview(prof);
      $('tplExtractBox').hidden = false;
      status.textContent = 'Aturan siap diperiksa sebelum disimpan.';
    });
  };

  function saveTpl(button, activate) {
    return A.runBusy(button, async function () {
      var prof; try { prof = getTplReviewProfile(); } catch (e) { toast('JSON profil tidak valid.', 'bad'); return; }
      if (!prof.jenis_dokumen) { $('tplSaveJenis').focus(); toast('Pilih jenis tulisan untuk template.', 'warn'); return; }
      var nama = $('tplSaveName').value.trim();
      if (!nama) { $('tplSaveName').focus(); toast('Isi nama template terlebih dahulu.', 'warn'); return; }
      var current = tplEditing && STATE.templates.find(function (row) { return row.ID_Template === tplEditing; });
      if (tplEditing && !current) { toast('Template tidak ditemukan. Segarkan daftar dan coba lagi.', 'bad'); return; }
      prof.nama_template = nama;
      var payload = Object.assign({}, current, { Nama_Template: nama, profil: prof, Aktif: activate || (current && current.Aktif === 'Ya') ? 'Ya' : 'Tidak' });
      var r = await A.writeSync('tpl.simpan', payload);
      toast(r.message, r.success ? 'ok' : 'bad');
      if (r.success) {
        invalidateTplReview();
        $('tplAuditJenis').value = prof.jenis_dokumen;
        clearTplAudit();
        A.renderAuditTarget();
      }
    });
  }

  $('btnSaveTpl').onclick = function () { return saveTpl(this, true); };
  $('btnSaveTplOnly').onclick = function () { return saveTpl(this, false); };

  function clearTplAudit() {
    auditRevision++;
    $('tplAuditResult').innerHTML = '';
    $('tplAuditStatus').textContent = '';
  }

  $('tplAuditJenis').onchange = function () {
    clearTplAudit();
    A.renderAuditTarget();
  };

  $('btnAuditTpl').onclick = function () {
    return A.runBusy(this, async function () {
      clearTplAudit();
      var revision = auditRevision;
      var status = $('tplAuditStatus'), kind = $('tplAuditJenis').value;
      var text = $('docEditor').value.trim();
      if (!kind) { $('tplAuditJenis').focus(); status.textContent = 'Pilih jenis tulisan yang akan diaudit.'; return; }
      if (!A.activeForKind(STATE.templates, kind)) { status.textContent = 'Aktifkan template untuk ' + kind + ' terlebih dahulu.'; return; }
      if (!text) { status.textContent = 'Isi naskah di Workspace sebelum menjalankan audit.'; return; }
      status.textContent = 'Sedang mengaudit naskah...';
      var r;
      try { r = await API.call('tpl.audit', { text: text, jenisDokumen: kind }); }
      catch (err) { if (revision === auditRevision) status.textContent = 'Audit gagal. Periksa koneksi dan coba lagi.'; return; }
      if (revision !== auditRevision) return;
      if (!r.success) { status.textContent = r.message || 'Audit belum berhasil.'; return; }
      var lap = r.data && r.data.laporan, used = r.data && r.data.template;
      if (!lap || !used) { status.textContent = 'Hasil audit belum bisa dibaca. Coba lagi.'; return; }
      var priorities = Array.isArray(lap.prioritas_perbaikan_top5) ? lap.prioritas_perbaikan_top5 : [];
      status.textContent = 'Audit selesai. Naskah dan template tidak diubah.';
      $('tplAuditResult').innerHTML = '<div class="coach-box">' +
        '<div class="row" style="justify-content:space-between"><b>Skor Kepatuhan Template</b><span class="badge b-ok mono">' + esc(lap.skor_kepatuhan ?? '—') + '/100</span></div>' +
        '<p class="writing-note">' + esc(used.jenis) + ' · ' + esc(used.nama) + '</p>' +
        '<p style="font-size:12px">' + esc(lap.ringkasan || '') + '</p>' +
        '<ul style="font-size:12px;margin:0;padding-left:18px">' + priorities.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ul></div>';
    });
  };

  $('tplListContainer').onclick = async function (e) {
    var edit = e.target.closest('[data-edittpl]');
    if (edit) {
      var row = STATE.templates.find(function (item) { return item.ID_Template === edit.dataset.edittpl; });
      if (!row) return;
      invalidateTplReview();
      tplEditing = row.ID_Template;
      var profile = A.tplProfile(row);
      $('tplReviewTitle').textContent = 'Edit template';
      $('tplSaveName').value = row.Nama_Template;
      $('tplSaveJenis').value = A.tplKind(row);
      $('tplSaveJson').value = profile ? JSON.stringify(profile, null, 2) : row.Profil_Aturan_JSON;
      $('btnSaveTplOnly').textContent = 'Simpan Perubahan';
      $('tplSaveJson').onchange();
      $('tplExtractBox').hidden = false;
      $('tplSaveName').focus();
      return;
    }
    var status = e.target.closest('[data-tpl-status]');
    var del = e.target.closest('[data-deltpl]');
    if (!status && (!del || !confirm('Hapus template ini?'))) return;
    return A.runBusy(status || del, async function () {
      var id = status ? status.dataset.tplStatus : del.dataset.deltpl;
      var r = status ? await A.writeSync('tpl.status', { id: id, aktif: status.dataset.active === 'true' }) : await A.writeSync('tpl.hapus', { id: id });
      toast(r.message, r.success ? 'ok' : 'bad');
      if (r.success) {
        if (tplEditing === id) invalidateTplReview();
        clearTplAudit();
      }
    });
  };

  /* ==================== SCIENTIFIC & LAB DATA STUDIO ==================== */
  function parseLabRows() {
    var lines = ($('labInputText').value || '').trim().split(/\r?\n/).filter(Boolean);
    return lines.map(function (l) {
      var parts = l.split(/[,;\t]+/).map(function (s) { return s.trim(); });
      return { x: Number(parts[0]), label: parts[0], replicates: parts.slice(1).map(Number).filter(isFinite) };
    });
  }

  function runLabCalcLocal() {
    try {
      var preset = $('labPreset').value, rows = parseLabRows();
      var res = preset === 'kalibrasi' ? MathLab.hitungKalibrasi(rows) : MathLab.hitungPerlakuan(rows);
      STATE.lastLabResult = res;
      if (res.tipe === 'kalibrasi') {
        $('labKpiGrid').innerHTML =
          '<div class="kpi hl"><span class="k-lbl">Koefisien R²</span><div class="k-val">' + res.regresi.rSquared + '</div></div>' +
          '<div class="kpi"><span class="k-lbl">Persamaan</span><div class="k-val" style="font-size:13px">' + esc(res.regresi.persamaan) + '</div></div>' +
          '<div class="kpi"><span class="k-lbl">LOD / LOQ</span><div class="k-val" style="font-size:14px">' + res.regresi.lod + ' / ' + res.regresi.loq + '</div></div>' +
          '<div class="kpi"><span class="k-lbl">RSD Maks</span><div class="k-val">' + res.rsdMaksPersen + '%</div></div>';
        $('labSvgBox').innerHTML = MathLab.renderSvgKalibrasi(res);
      } else {
        $('labKpiGrid').innerHTML =
          '<div class="kpi hl"><span class="k-lbl">Kelompok Tertinggi</span><div class="k-val" style="font-size:14px">' + esc(res.kelompokTertinggi.label) + ' (' + res.kelompokTertinggi.mean + ')</div></div>' +
          '<div class="kpi"><span class="k-lbl">ANOVA F-Statistik</span><div class="k-val">' + res.anova.fStatistik + '</div></div>';
        $('labSvgBox').innerHTML = MathLab.renderSvgBar(res);
      }
    } catch (err) { toast(err.message, 'warn'); }
  }
  A.runLabCalcLocal = runLabCalcLocal;

  $('btnLabCalc').onclick = function () { runLabCalcLocal(); toast('Perhitungan eksak selesai (0 ms deterministik).', 'ok'); };
  $('labPreset').onchange = function () {
    if (this.value === 'perlakuan') {
      $('labTitle').value = 'Pengaruh pH terhadap Efisiensi Degradasi Metilen Biru (%)';
      $('labInputText').value = 'pH 3, 63.4, 65.1, 64.1\npH 5, 91.2, 92.6, 91.8\npH 7, 77.3, 79.5, 78.4\npH 9, 54.0, 55.2, 54.6';
    } else {
      $('labTitle').value = 'Kurva Kalibrasi Metilen Biru (UV-Vis 664 nm)';
      $('labInputText').value = '2.0, 0.086, 0.088, 0.085\n5.0, 0.210, 0.208, 0.213\n10.0, 0.418, 0.415, 0.421\n15.0, 0.624, 0.629, 0.621\n20.0, 0.822, 0.829, 0.826';
    }
    runLabCalcLocal();
  };

  $('btnLabToEditor').onclick = function () {
    if (!STATE.lastLabResult) runLabCalcLocal();
    if (!STATE.lastLabResult) return;
    var md = MathLab.toMarkdownTable(STATE.lastLabResult, $('labTitle').value);
    $('docEditor').value = ($('docEditor').value ? $('docEditor').value + '\n\n' : '') + md;
    A.updateEditorStats(); toast('Tabel & hasil hitung eksak disisipkan ke Editor.', 'ok'); A.navigate('workspace');
  };

  $('btnLabAnalyzeAi').onclick = function () {
    runLabCalcLocal();
    A.runBusy(this, async function () {
      var r = await API.call('lab.analisa', {
        title: $('labTitle').value, conditions: $('labCond').value, discipline: $('selDiscipline').value,
        mathResult: STATE.lastLabResult
      });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var an = r.data.analisa || {};
      $('labAiOut').innerHTML = '<div class="coach-box">' +
        '<b>Rekomendasi Analisis (' + esc((an.audit_kualitas_data && an.audit_kualitas_data.status) || 'Selesai') + ')</b>' +
        '<div style="font-size:12.5px"><b>Uji disarankan:</b> ' + esc((an.rekomendasi_analisis && an.rekomendasi_analisis.uji_statistik_disarankan) || '-') + '</div>' +
        '<div class="output-body" style="padding:8px 0">' + A.renderMd(an.draf_narasi_bab4_markdown || '') + '</div></div>';
      if (an.draf_narasi_bab4_markdown) A.showOutput('Narasi Bab 4: ' + $('labTitle').value, an.draf_narasi_bab4_markdown, 'Deterministik + AI');
      toast('Analisis ilmiah & draf Bab 4 selesai.', 'ok');
    });
  };

  $('btnLabSave').onclick = function () {
    runLabCalcLocal();
    A.runBusy(this, async function () {
      var r = await A.writeSync('lab.simpan', {
        title: $('labTitle').value, preset: $('labPreset').value, discipline: $('selDiscipline').value,
        mentah: $('labInputText').value, hitung: STATE.lastLabResult
      });
      toast(r.message, r.success ? 'ok' : 'bad');
    });
  };

  $('labSavedList').onclick = async function (e) {
    var ld = e.target.closest('[data-loadlab]');
    if (ld) {
      var item = STATE.lab.find(function (x) { return x.ID_Data === ld.dataset.loadlab; });
      if (!item) return;
      $('labPreset').value = item.Preset_Tipe === 'perlakuan' ? 'perlakuan' : 'kalibrasi';
      $('labTitle').value = item.Judul_Eksperimen || '';
      $('labCond').value = item.Variabel_Satuan_JSON || '';
      $('labInputText').value = item.Data_Mentah_JSON || '';
      runLabCalcLocal();
      toast('Eksperimen "' + item.Judul_Eksperimen + '" dimuat & dihitung eksak (0 ms).', 'ok');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    var d = e.target.closest('[data-dellab]');
    if (d && confirm('Hapus data eksperimen ini?')) {
      var r = await A.writeSync('lab.hapus', { id: d.dataset.dellab });
      toast(r.message, r.success ? 'ok' : 'bad');
    }
  };

  if ($('demoTourBar')) {
    $('demoTourBar').onclick = function (e) {
      if (e.target.closest('#btnCloseTour')) { $('demoTourBar').hidden = true; return; }
      var st = e.target.closest('[data-tour]');
      if (st) {
        if (st.dataset.tour === 'preview') A.openDocPreview();
        else A.navigate(st.dataset.tour);
      }
    };
  }

  $('btnAnalyzeSpec').onclick = function () {
    A.runBusy(this, async function () {
      var f = $('specFile').files && $('specFile').files[0];
      if (!f) { toast('Pilih gambar grafik/spektrum dulu.', 'warn'); return; }
      if (f.size > 6 * 1024 * 1024) { toast('Ukuran gambar maks. 6 MB.', 'bad'); return; }
      var b64 = await new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsDataURL(f); });
      var r = await API.call('lab.spektrum', { gambar: b64, mime: f.type, keterangan: $('specInfo').value });
      if (!r.success) { toast(r.message, 'bad'); return; }
      $('specOut').innerHTML = '<div class="output-body" style="border:1px solid var(--line);border-radius:8px">' + A.renderMd(r.data.teks) + '</div>';
    });
  };

  /* ==================== RESEARCH GAP, SIDANG & BIMBINGAN ==================== */
  $('btnRunGap').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('gap.analisa', { topic: $('gapTopic').value.trim() || $('inTopic').value.trim() });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var h = r.data.hasil || {};
      $('gapResultBox').innerHTML = '<div class="coach-box"><p style="font-size:12.5px">' + esc(h.ringkasan_lanskap || '') + '</p>' +
        (h.celah_penelitian || []).map(function (g) {
          return '<div style="padding-top:6px;border-top:1px dashed var(--line-strong);font-size:12px"><b>Gap: ' + esc(g.judul_gap) + '</b><div>Bukti: ' + esc(g.bukti_dari_pustaka) + '</div><div style="color:var(--primary)">Rumusan: ' + esc(g.saran_rumusan_masalah) + '</div></div>';
        }).join('') + '</div>';
    });
  };

  $('btnRunSidang').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('sidang.simulasi', { text: $('docEditor').value, docType: $('selDocType').value });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var ev = r.data.evaluasi || {}, a3 = ev.evaluasi_3_agen || {};
      $('sidangResultBox').innerHTML = '<div class="coach-box">' +
        '<div class="grid-3">' +
          '<div class="kpi"><span class="k-lbl">Metodologi</span><div class="k-val">' + ((a3.penguji_metodologi && a3.penguji_metodologi.skor) || 0) + '</div></div>' +
          '<div class="kpi"><span class="k-lbl">Bahasa/EYD</span><div class="k-val">' + ((a3.editor_bahasa_jurnal && a3.editor_bahasa_jurnal.skor) || 0) + '</div></div>' +
          '<div class="kpi"><span class="k-lbl">Kebaruan</span><div class="k-val">' + ((a3.reviewer_kebaruan && a3.reviewer_kebaruan.skor) || 0) + '</div></div>' +
        '</div>' +
        (ev.prediksi_pertanyaan_sidang || []).slice(0, 5).map(function (q, i) {
          return '<div style="font-size:12px;padding:7px 9px;background:var(--amber-soft);border:1px solid var(--amber-line);border-radius:6px"><b>Pertanyaan #' + (i + 1) + ' (' + esc(q.penguji) + '):</b> ' + esc(q.pertanyaan) + '<div style="color:var(--ink-2);margin-top:3px"><i>Panduan:</i> ' + esc(q.panduan_jawaban) + '</div></div>';
        }).join('') + '</div>';
    });
  };

  $('btnAddBim').onclick = async function () {
    var bab = prompt('Bab yang direvisi (mis. Bab 3):', 'Bab 3'); if (!bab) return;
    var masukan = prompt('Masukan dosen pembimbing:'); if (!masukan) return;
    var r = await A.writeSync('bim.simpan', { Bab: bab, Masukan_Pembimbing: masukan, Status: 'Belum' });
    toast(r.message, r.success ? 'ok' : 'bad');
  };

  $('bimTableBody').onclick = async function (e) {
    var d = e.target.closest('[data-delbim]');
    if (d && confirm('Hapus catatan bimbingan ini?')) {
      var r = await A.writeSync('bim.hapus', { id: d.dataset.delbim });
      toast(r.message, r.success ? 'ok' : 'bad');
    }
  };

  /* ==================== MIGRASI DATABASE & PANEL ADMIN ==================== */
  function renderMigReport(data) {
    $('migReportBox').innerHTML = '<div style="font-size:12.5px;margin-bottom:8px">Sumber: <b>' + esc(data.sumberNama) + '</b> (' + (data.dryRun ? 'Simulasi Dry-Run' : 'Eksekusi Selesai') + ')</div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Sheet</th><th>Sumber</th><th>Tambah</th><th>Perbarui</th><th>Lewati</th><th>Status</th></tr></thead><tbody>' +
      (data.laporan || []).map(function (x) {
        return '<tr><td class="mono">' + esc(x.sheet) + '</td><td>' + x.sourceCount + '</td><td style="color:var(--ok)">+' + x.inserted + '</td><td style="color:var(--primary)">' + x.updated + '</td><td>' + x.skipped + '</td><td>' + esc(x.status) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  $('btnMigDry').onclick = function () {
    A.runBusy(this, async function () {
      var r = await API.call('migrasi.pindai', { sourceId: $('inMigSource').value.trim() });
      toast(r.message, r.success ? 'ok' : 'bad');
      if (r.success) renderMigReport(r.data);
    });
  };
  $('btnMigRun').onclick = function () {
    if (API.isDemoMode()) { toast('Eksekusi migrasi terkunci di Mode Demo (gunakan tombol Pindai Dry-Run untuk simulasi).', 'warn'); return; }
    if (!confirm('Jalankan migrasi & sinkronisasi delta sekarang? Spreadsheet lama TIDAK akan disentuh.')) return;
    A.runBusy(this, async function () {
      var r = await API.call('migrasi.jalankan', { sourceId: $('inMigSource').value.trim() });
      toast(r.message, r.success ? 'ok' : 'bad');
      if (r.success) { renderMigReport(r.data); await A.refreshBootstrap(true); }
    });
  };

  $('btnSaveRahasia').onclick = function () {
    if (API.isDemoMode()) { toast('Konfigurasi sistem & Login Google terkunci di Mode Demo.', 'warn'); return; }
    A.runBusy(this, async function () {
      var r = await API.call('rahasia.simpan', { GOOGLE_CLIENT_ID: $('admClientId').value.trim(), APP_URL: $('admAppUrl').value.trim(), ADMIN_EMAILS: $('admEmails').value.trim() });
      toast(r.message, r.success ? 'ok' : 'bad');
    });
  };
  $('btnChangeDarurat').onclick = async function () {
    if (API.isDemoMode()) { toast('Ganti Sandi Darurat terkunci di Mode Demo.', 'warn'); return; }
    var p = prompt('Masukkan kata sandi darurat baru (min. 10 karakter, huruf + angka):'); if (!p) return;
    var r = await API.call('auth.gantiDarurat', { passwordBaru: p });
    toast(r.message, r.success ? 'ok' : 'bad');
  };
  $('btnFlushLogs').onclick = async function () {
    if (API.isDemoMode()) { toast('Flush Log terkunci di Mode Demo.', 'warn'); return; }
    var r = await API.call('sistem.flushLogs', {});
    toast(r.message, r.success ? 'ok' : 'bad');
  };
  $('btnAddUser').onclick = async function () {
    var email = prompt('Email Gmail anggota tim:'); if (!email) return;
    var nama = prompt('Nama lengkap:') || email.split('@')[0];
    var peran = API.isDemoMode()
      ? 'MEMBER'
      : (confirm('Jadikan Admin? (OK = Admin, Cancel = Peserta)') ? 'ADMIN' : 'MEMBER');
    var r = await A.writeSync('user.simpan', { email: email, nama: nama, peran: peran, status: 'Aktif' });
    toast(r.message, r.success ? 'ok' : 'bad');
  };
  $('userTableBody').onclick = async function (e) {
    var tg = e.target.closest('[data-toggleuser]');
    if (tg) {
      var u = STATE.users.find(function (x) { return x.ID_User === tg.dataset.toggleuser; });
      if (!u) return;
      var nextRole = tg.dataset.nextrole;
      if (API.isDemoMode() && nextRole === 'ADMIN') {
        toast('Di Mode Demo, anggota peserta tidak dapat diubah menjadi Admin.', 'warn');
        return;
      }
      var nextLabel = nextRole === 'ADMIN' ? 'Admin' : 'Peserta';
      if (!confirm('Ubah peran ' + u.Email + ' menjadi ' + nextLabel + '? Sesi aktif akun ini akan otomatis disegarkan.')) return;
      var rUp = await A.writeSync('user.simpan', { email: u.Email, nama: u.Nama, peran: nextRole, status: u.Status || 'Aktif', institusi: u.Institusi || '' });
      toast(rUp.message, rUp.success ? 'ok' : 'bad');
      return;
    }
    var d = e.target.closest('[data-deluser]');
    if (d) {
      var uDel = STATE.users.find(function (x) { return x.ID_User === d.dataset.deluser; });
      if (API.isDemoMode() && uDel && String(uDel.Peran || '').toUpperCase() === 'ADMIN') {
        toast('Akun Admin bersifat read-only di Mode Demo.', 'warn');
        return;
      }
      if (confirm('Hapus anggota tim ini dan cabut sesinya?')) {
        var r = await A.writeSync('user.hapus', { id: d.dataset.deluser });
        toast(r.message, r.success ? 'ok' : 'bad');
      }
    }
  };

  /* ==================== SKILL /humanizer & /sinta + TURBO2 CONTROLS ==================== */
  function renderHumanizerScan(scan, hasil) {
    if (!scan) return;
    var skorAwal = scan.skorAlamiAwal || 0;
    var skorAkhir = hasil && hasil.skor_alami_sesudah ? hasil.skor_alami_sesudah : null;
    var items = (hasil && hasil.pola_ai_dibersihkan && hasil.pola_ai_dibersihkan.length)
      ? hasil.pola_ai_dibersihkan.map(function (p) {
          return '<div style="font-size:11.5px;border-top:1px dashed var(--line-strong);padding-top:4px"><b>' + esc(p.kategori) + ':</b> <span style="color:var(--bad)">' + esc(p.contoh_asli) + '</span> → <span style="color:var(--ok)">' + esc(p.perbaikan) + '</span></div>';
        }).join('')
      : (scan.temuan || []).map(function (t) {
          return '<div style="font-size:11.5px;border-top:1px dashed var(--line-strong);padding-top:4px"><b>' + esc(t.kategori) + '</b> (' + t.jumlah + '×): ' + esc((t.contoh || []).join(', ')) + '</div>';
        }).join('');
    $('humanizerScanOut').innerHTML =
      '<div style="display:grid;gap:5px;padding-top:6px">' +
        '<div class="row" style="justify-content:space-between;font-size:12px">' +
          '<span>Kealamian: <b class="mono">' + skorAwal + '/100</b>' + (skorAkhir ? ' → <b class="mono" style="color:var(--ok)">' + skorAkhir + '/100</b>' : '') + '</span>' +
          '<span class="badge ' + (scan.totalPolaTerdeteksi ? 'b-amber' : 'b-ok') + '">' + scan.totalPolaTerdeteksi + ' pola AI</span>' +
        '</div>' +
        (items || '<div style="font-size:11.5px;color:var(--ok)">Tidak ditemukan pola klise AI mencolok.</div>') +
      '</div>';
  }

  $('btnScanAi').onclick = function () {
    var txt = A.getSelectedInEditor() || $('docEditor').value.trim();
    if (txt.length < 30) { toast('Blok atau masukkan minimal 30 karakter teks di Editor.', 'warn'); return; }
    A.runBusy(this, async function () {
      var r = await API.call('humanizer.proses', { text: txt, auditOnly: true });
      if (!r.success) { toast(r.message, 'bad'); return; }
      renderHumanizerScan(r.data.scan, null);
      toast(r.message || 'Pemindaian pola AI selesai.', 'ok');
    });
  };

  $('btnHumanize').onclick = function () {
    var txt = A.getSelectedInEditor() || $('docEditor').value.trim();
    if (txt.length < 30) { toast('Blok atau masukkan minimal 30 karakter teks di Editor.', 'warn'); return; }
    A.runBusy(this, async function () {
      var mode = $('selHumanMode').value;
      var r = await API.call('humanizer.proses', { text: txt, mode: mode });
      if (!r.success) { toast(r.message, 'bad'); return; }
      renderHumanizerScan(r.data.scan, r.data.hasil);
      A.showOutput('Humanizer Akademik (' + mode + ')', r.data.teks, 'Kealamian ' + ((r.data.hasil && r.data.hasil.skor_alami_sesudah) || '-') + '/100');
      toast(r.message || 'Humanizer selesai.', 'ok');
    });
  };

  $('btnRunSinta').onclick = function () {
    var txt = $('docEditor').value.trim();
    if (txt.length < 120) { toast('Masukkan minimal 120 karakter naskah di Editor (atau klik Muat Contoh Skripsi Kimia).', 'warn'); return; }
    A.runBusy(this, async function () {
      var target = $('selSintaTarget').value;
      var r = await API.call('sinta.audit', { text: txt, targetLevel: target, discipline: $('selDiscipline').value });
      if (!r.success) { toast(r.message, 'bad'); return; }
      var lap = r.data.laporan || {}, m = r.data.metrics || {}, dim = lap.skor_dimensi || {};
      var dimRows = [
        ['Kebaruan', dim.kebaruan_novelty],
        ['Metode', dim.kedalaman_metode],
        ['Hasil & Bahas', dim.hasil_pembahasan],
        ['Pustaka & DOI', dim.mutu_referensi_doi],
        ['IMRAD & OJS', dim.sistematika_imrad_ojs]
      ].map(function (x) {
        var v = Number(x[1]) || 0;
        return '<div class="meter-row"><span>' + esc(x[0]) + '</span><div class="meter-track"><i style="width:' + Math.min(100, v) + '%"></i></div><b class="mono">' + v + '</b></div>';
      }).join('');
      var checks = (lap.checklist_ojs || []).map(function (c) {
        var bc = c.status === 'Siap' ? 'b-ok' : (c.status === 'Belum Ada' ? 'b-bad' : 'b-amber');
        return '<div class="rec-row"><div><b>' + esc(c.kriteria) + '</b><div style="font-size:11.5px;color:var(--ink-2)">' + esc(c.saran || c.bukti) + '</div></div><span class="badge ' + bc + '">' + esc(c.status) + '</span></div>';
      }).join('');
      var plans = (lap.rencana_naik_peringkat || []).map(function (pl) {
        return '<li><b>' + esc(pl.aksi) + '</b> <span class="badge b-blue">' + esc(pl.dampak_skor || '') + '</span></li>';
      }).join('');
      $('sintaResultBox').innerHTML =
        '<div class="coach-box" style="margin-top:8px">' +
          '<div class="grid-4">' +
            '<div class="kpi hl"><span class="k-lbl">Skor ARJUNA</span><div class="k-val">' + (lap.skor_arjuna || 0) + '/100</div></div>' +
            '<div class="kpi"><span class="k-lbl">Prediksi Level</span><div class="k-val" style="font-size:15px">' + esc(lap.prediksi_level || '-') + '</div></div>' +
            '<div class="kpi"><span class="k-lbl">Pustaka DOI</span><div class="k-val">' + (m.persenMemilikiDOI || 0) + '%</div></div>' +
            '<div class="kpi"><span class="k-lbl">Kelengkapan IMRAD</span><div class="k-val">' + (m.skorKelengkapanIMRAD || 0) + '%</div></div>' +
          '</div>' +
          '<p style="font-size:12.5px">' + esc(lap.ringkasan_eksekutif || '') + '</p>' +
          '<div style="display:grid;gap:5px">' + dimRows + '</div>' +
          (checks ? '<div style="display:grid;gap:4px">' + checks + '</div>' : '') +
          (plans ? '<div><b style="font-size:12px">Rencana Naik Peringkat SINTA:</b><ol style="margin:4px 0 0;padding-left:18px;font-size:12px">' + plans + '</ol></div>' : '') +
          '<div style="font-size:11.5px;color:var(--amber-ink);background:var(--amber-soft);padding:6px 9px;border-radius:6px">' + esc(lap.catatan_plagiarisme || 'Wajib uji kemiripan Turnitin/iThenticate (<15-20%) sebelum submit OJS.') + '</div>' +
        '</div>';
      toast(r.message || 'Audit SINTA selesai.', 'ok');
    });
  };

  $('btnForceRefresh').onclick = function () {
    A.runBusy(this, async function () {
      await A.refreshBootstrap(true);
      toast('Data terbaru disegarkan dari server.', 'ok');
    });
  };

  $('btnClearCache').onclick = function () {
    if (API.isDemoMode()) { toast('Bersihkan Cache Server terkunci di Mode Demo.', 'warn'); return; }
    A.runBusy(this, async function () {
      var r = await API.call('sistem.bersihkanCache', {});
      toast(r.message, r.success ? 'ok' : 'bad');
      if (r.success) await A.refreshBootstrap(true);
    });
  };

  /* ==================== KRITIK & SARAN (KHUSUS MODE DEMO) ==================== */
  var STAR_LABELS = ['', '1/5 — Perlu banyak perbaikan', '2/5 — Cukup, masih kurang', '3/5 — Lumayan membantu', '4/5 — Bagus & bermanfaat', '5/5 — Sangat puas & siap pakai!'];
  function setFbStars(n) {
    STATE.fbRating = n;
    A.$$('#fbStarRow .star-btn').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.star) <= n); });
    if ($('fbStarHint')) $('fbStarHint').textContent = STAR_LABELS[n] || 'Klik salah satu bintang';
  }
  if ($('fbStarRow')) {
    $('fbStarRow').onclick = function (e) {
      var btn = e.target.closest('[data-star]');
      if (btn) setFbStars(Number(btn.dataset.star));
    };
  }
  if ($('formFeedback')) {
    $('formFeedback').onsubmit = function (e) {
      e.preventDefault();
      if (!STATE.fbRating) { toast('Pilih penilaian bintang 1 sampai 5 terlebih dahulu.', 'warn'); return; }
      var minatEl = document.querySelector('input[name="fbMinat"]:checked');
      if (!minatEl) { toast('Pilih tingkat minat Anda terlebih dahulu.', 'warn'); return; }
      var kritik = $('fbKritik').value.trim();
      if (kritik.length < 5) { toast('Tuliskan kritik atau saran minimal 5 karakter.', 'warn'); $('fbKritik').focus(); return; }
      var fitur = A.$$('input[name="fbFitur"]:checked').map(function (c) { return c.value; });
      A.runBusy($('btnSubmitFb'), async function () {
        var payload = {
          rating: STATE.fbRating,
          minat: minatEl.value,
          status: $('fbStatus').value,
          nama: $('fbNama').value.trim(),
          fitur: fitur,
          kritik: kritik,
          kontak: $('fbKontak').value.trim(),
          website: $('fbHp') ? $('fbHp').value : '',
          sumber: 'Demo'
        };
        var r = await API.call('feedback.kirim', payload, { live: API.isConfigured() });
        if (!r || !r.success) { toast((r && r.message) || 'Gagal mengirim masukan. Coba lagi.', 'bad'); return; }
        $('fbFormCard').hidden = true;
        $('fbThanksBox').hidden = false;
        $('fbThanksMsg').textContent = r.message || 'Terima kasih! Kritik & saran Anda sudah tersimpan.';
        toast(r.message || 'Masukan terkirim!', 'ok');
      });
    };
  }
  if ($('btnFbBackWs')) $('btnFbBackWs').onclick = function () { A.navigate('workspace'); };
  if ($('btnFbAgain')) {
    $('btnFbAgain').onclick = function () {
      $('formFeedback').reset();
      setFbStars(0);
      $('fbThanksBox').hidden = true;
      $('fbFormCard').hidden = false;
    };
  }
  if ($('btnRefreshFb')) {
    $('btnRefreshFb').onclick = function () {
      A.runBusy(this, async function () {
        var r = await API.call('feedback.list', {}, { fresh: true });
        if (!r || !r.success) { toast((r && r.message) || 'Gagal memuat rekap.', 'bad'); return; }
        STATE.feedback = r.data || STATE.feedback;
        A.hydrate({ me: STATE.me, config: STATE.config, ai: STATE.ai, pustaka: STATE.pustaka, templates: STATE.templates, lab: STATE.lab, gap: STATE.gap, bimbingan: STATE.bimbingan, users: STATE.users, rahasia: STATE.rahasia, feedback: STATE.feedback });
        toast('Rekap kritik & saran diperbarui.', 'ok');
      });
    };
  }

  /* ==================== PREFETCH NIAT (§4.4) & POLLING ADAPTIF (§4.6) ==================== */
  var _lastIntent = {};
  ['mouseover', 'touchstart', 'focusin'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.nav-btn[data-route]') : null;
      if (!btn) return;
      var rt = btn.dataset.route, list = A.ROUTE_PREFETCH[rt];
      if (!list || Date.now() - (_lastIntent[rt] || 0) < 30000) return;
      _lastIntent[rt] = Date.now();
      API.prefetch(list, true);
    }, { passive: true });
  });

  var _lastActiveTs = Date.now();
  ['click', 'keydown', 'pointerdown'].forEach(function (ev) {
    document.addEventListener(ev, function () { _lastActiveTs = Date.now(); }, { passive: true });
  });
  setInterval(function () {
    if (document.visibilityState !== 'visible' || $('appShell').hidden || API.isDemoMode()) return;
    var idleMs = Date.now() - _lastActiveTs;
    if (idleMs > 120000 && Math.random() > 0.34) return; // 60 dtk aktif -> ~180 dtk diam
    API.swr('bootstrap', 'bootstrap', {}, { ttl: 55000, onData: function (d) { A.hydrate(d); } });
  }, 60000);

  /* ==================== OFFLINE & BOOTSTRAP INIT (TURBO2 §4.3 F5 = 0ms) ==================== */
  function syncOnline() { $('offlineBanner').hidden = navigator.onLine !== false; }
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);

  function captureOpenRouterCallback() {
    try {
      var params = new URLSearchParams(location.search);
      var orCode = params.get('code');
      var orErr = params.get('error');
      var rawPkce = sessionStorage.getItem('acw:or_pkce');
      if (orErr) {
        sessionStorage.removeItem('acw:or_pkce');
        history.replaceState(null, '', location.pathname + '#/ai');
        toast('Otorisasi OpenRouter dibatalkan (' + orErr + ').', 'warn');
        return;
      }
      if (!orCode) return;
      sessionStorage.removeItem('acw:or_pkce');
      history.replaceState(null, '', location.pathname + '#/ai');
      if (!rawPkce) {
        toast('Sesi otorisasi OpenRouter sudah dipakai atau kedaluwarsa. Klik Hubungkan OpenRouter lagi.', 'warn');
        return;
      }
      var pkce = JSON.parse(rawPkce);
      if (!pkce || !pkce.verifier || (Date.now() - (pkce.ts || 0)) > 900000) {
        toast('Sesi PKCE OpenRouter kedaluwarsa (>15 menit). Silakan klik Hubungkan OpenRouter lagi.', 'warn');
        return;
      }
      A._pendingOrOAuth = { id: pkce.aiId || '', code: orCode, codeVerifier: pkce.verifier };
    } catch (e) { }
  }

  async function init() {
    A.initTheme();
    syncOnline();
    captureOpenRouterCallback();
    var wantsDemo = false;
    try {
      var spInit = new URLSearchParams(location.search);
      if (spInit.get('demo') === '1') {
        wantsDemo = true;
        history.replaceState(null, '', location.pathname + (location.hash || '#/workspace'));
      }
    } catch (e) { }
    if (!API.isConfigured()) {
      $('configWarning').hidden = false;
      if (wantsDemo) A.startDemoMode();
      return;
    }
    var sess = API.loadSession();
    if (sess && sess.token) {
      var cached = API.Store.get('bootstrap');
      if (cached && cached.d) {
        var adaOrCallback = !!A._pendingOrOAuth;
        // §4.3 gas-scale-turbo2: F5 tampil seketika 0 ms, revalidasi diam di latar (lewati bila OAuth exchange sudah akan refresh bootstrap)
        A.enterApp(cached.d);
        if (!adaOrCallback) {
          API.call('bootstrap', {}, { diam: true }).then(function (r) {
            if (r && r.success) {
              var changed = API.Store.set('bootstrap', r.data);
              if (changed) A.hydrate(r.data);
              A.updatePerfBadge();
            }
          });
        }
        return;
      }
      var r = await API.call('bootstrap', {}, {});
      if (r && r.success) { API.Store.set('bootstrap', r.data); A.enterApp(r.data); return; }
      A.showLogin();
    }
    if (wantsDemo) {
      API.hangatkan('app');
      A.startDemoMode();
      return;
    }
    // Hangatkan GAS saat layar login tampil selagi user mengetik sandi (§4.7)
    API.hangatkan('app');
    var cfg = await API.call('auth.config', {});
    if (cfg && cfg.success && cfg.data) {
      if (A._pendingOrOAuth) {
        $('loginSubtitle').textContent = 'Masuk kembali ke akun Anda untuk menyelesaikan koneksi OpenRouter OAuth.';
      } else if (cfg.data.institusi) {
        $('loginSubtitle').textContent = cfg.data.institusi + ' — masuk dengan akun Google tim atau Admin Darurat.';
      }
      if (cfg.data.googleClientId) A.setupGoogleLogin(cfg.data.googleClientId);
    }
  }

  init();
})();
