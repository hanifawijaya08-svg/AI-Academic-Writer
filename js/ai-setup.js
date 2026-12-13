/**
 * ai-setup.js — Modul Setup API AI Multi-Penyedia (skill: setup-ai-api + Mode Hybrid Pribadi/Tim).
 * Terintegrasi dengan palet Stitch AI Academic Workspace (#1E3A5F, #2563EB, Light & Dark Mode).
 */
(function (global) {
  'use strict';

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var jam = function (iso) {
    try { return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  };

  function pasang(el, opsi) {
    var o = Object.assign({
      isAdmin: false,
      toast: function () { },
      saatBerubah: function () { }
    }, opsi || {});
    if (!o.api) throw new Error('AiSetup: opsi.api wajib diisi.');

    var list = [], kat = { preset: {}, urutan: [], kebutuhan: 'teks' };
    var MODEL = {}, CARI = {};

    function p_(id) { return list.find(function (x) { return x.id === id; }); }
    function rek(p) { return ((kat.preset[p.preset] || {}).model || []); }
    function tanda(x) {
      return (x.gambar === true ? (x.tebak ? ' · [gambar?]' : ' · [gambar/PDF]') : x.gambar === false ? ' · teks saja' : '') +
        (x.gratis ? ' · gratis' : '') + (x.usang ? ' · usang' : '');
    }
    function label(x) { return x.id + (x.ket ? ' — ' + x.ket : x.nama ? ' — ' + x.nama : '') + tanda(x); }
    function opt(x, cur) { return '<option value="' + esc(x.id) + '" ' + (x.id === cur ? 'selected' : '') + '>' + esc(label(x)) + '</option>'; }

    function opsiModel(p) {
      var m = MODEL[p.id] || {}, r = rek(p), ids = new Set(r.map(function (x) { return x.id; }));
      var q = (CARI[p.id] || '').toLowerCase();
      var cocok = function (x) { return !q || (x.id + ' ' + (x.nama || '')).toLowerCase().indexOf(q) > -1 || x.id === p.model; };
      var semua = (m.langsung || []).filter(function (x) { return !ids.has(x.id); }).filter(cocok);
      var h = '';
      if (!r.concat(m.langsung || []).some(function (x) { return x.id === p.model; })) {
        h += '<optgroup label="Dipakai sekarang"><option value="' + esc(p.model) + '" selected>' + esc(p.model) + '</option></optgroup>';
      }
      if (r.length) h += '<optgroup label="Rekomendasi">' + r.map(function (x) { return opt(x, p.model); }).join('') + '</optgroup>';
      if (semua.length) h += '<optgroup label="Semua model dari ' + esc(p.penyedia) + ' (' + semua.length + ')">' + semua.map(function (x) { return opt(x, p.model); }).join('') + '</optgroup>';
      return h + '<optgroup label="Lainnya"><option value="__lain__">Ketik ID model lain...</option></optgroup>';
    }

    function ketModel(p) {
      var m = MODEL[p.id] || {};
      if (m.status) return '<span class="badge ' + (m.status.k === 'ok' ? 'b-ok' : m.status.k === 'bad' ? 'b-bad' : 'b-gray') + '">' + esc(m.status.t) + '</span>';
      if (m.memuat) return 'Memuat daftar model dari ' + esc(p.penyedia) + '...';
      if (m.galat) return '<span style="color:var(--bad)">' + esc(m.galat) + '</span> · menampilkan rekomendasi.';
      if (m.langsung) return m.langsung.length + ' model dimuat pukul ' + esc(jam(m.diambil)) + '.';
      return 'Menampilkan rekomendasi bawaan. Klik segarkan untuk mengambil daftar langsung dari API penyedia.';
    }

    function kartu(p, i) {
      var m = MODEL[p.id] || {};
      var sumberBadge = p.sumberKunci === 'Pribadi' ? '<span class="badge b-ok">Kunci Pribadi</span>' :
        (p.sumberKunci === 'Tim' ? '<span class="badge b-blue">Kunci Tim</span>' : '<span class="badge b-bad">Belum Ada Kunci</span>');
      var adminCtrl = o.isAdmin ? (
        '<button class="btn sm" data-naik="' + i + '" ' + (i === 0 ? 'disabled' : '') + ' title="Naikkan prioritas">↑</button>' +
        '<button class="btn sm" data-turun="' + i + '" ' + (i === list.length - 1 ? 'disabled' : '') + ' title="Turunkan prioritas">↓</button>'
      ) : '';
      return '<div class="card" style="' + (p.aktif ? '' : 'opacity:0.65;') + 'display:grid;gap:10px" data-kartu="' + esc(p.id) + '">' +
        '<div class="row" style="justify-content:space-between">' +
          '<div class="row"><span class="tag-mono" style="background:var(--navy);color:#fff;border-color:var(--navy)">#' + (i + 1) + '</span>' +
            adminCtrl + '<b>' + esc(p.penyedia) + '</b> ' + sumberBadge +
            (p.dingin ? '<span class="badge b-amber">Jeda 429 (10 mnt)</span>' : '') +
            (p.aktif ? '' : '<span class="badge b-gray">Nonaktif</span>') +
          '</div>' +
          '<div class="row">' +
            (o.isAdmin ? '<label class="chk-row"><input type="checkbox" data-aktif="' + esc(p.id) + '" ' + (p.aktif ? 'checked' : '') + '> Aktif</label>' : '') +
            '<button class="btn sm" data-uji="' + esc(p.id) + '">Uji Koneksi</button>' +
          '</div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Model AI (' + esc(p.jenis === 'gemini' ? 'Gemini API' : 'OpenAI-Compatible') + ')</label>' +
            ((m.langsung || []).length > 25 ? '<input class="input" data-cari="' + esc(p.id) + '" placeholder="Cari model..." value="' + esc(CARI[p.id] || '') + '">' : '') +
            '<div class="row" style="flex-wrap:nowrap">' +
              '<select class="select mono" data-model="' + esc(p.id) + '" ' + (o.isAdmin ? '' : 'disabled') + '>' + opsiModel(p) + '</select>' +
              '<button class="btn sm" data-muat="' + esc(p.id) + '" title="Muat ulang daftar model">↻</button>' +
            '</div>' +
            '<div class="row" data-lain="' + esc(p.id) + '" hidden style="flex-wrap:nowrap">' +
              '<input class="input mono" placeholder="ID model persis"><button class="btn sm primary" data-pakai="' + esc(p.id) + '">Pakai</button>' +
            '</div>' +
            '<div style="font-size:11.5px;color:var(--ink-2)" data-ket="' + esc(p.id) + '">' + ketModel(p) + '</div>' +
          '</div>' +
          '<div class="field"><label>Kunci API (' + (o.isAdmin ? 'Mode Hybrid: Tim / Pribadi' : 'Kunci Pribadi Anda — Opsional') + ')</label>' +
            '<div class="row" style="flex-wrap:nowrap">' +
              '<input class="input mono" type="password" data-kunci="' + esc(p.id) + '" placeholder="' + (p.punyaKunci ? esc(p.kunci) + ' (isi untuk ganti)' : 'Tempel kunci API...') + '" autocomplete="off">' +
              (o.isAdmin ? '<button class="btn sm navy" data-simpankunci="' + esc(p.id) + '" data-mode="tim">Simpan Tim</button>' : '') +
              '<button class="btn sm primary" data-simpankunci="' + esc(p.id) + '" data-mode="pribadi">Pribadi</button>' +
            '</div>' +
            '<div class="row" style="justify-content:space-between;font-size:11.5px;color:var(--ink-2)">' +
              (p.kunciUrl ? '<a href="' + esc(p.kunciUrl) + '" target="_blank" rel="noopener">Ambil kunci API ' + esc(p.penyedia) + ' ↗</a>' : '<span>Endpoint: ' + esc(p.endpoint) + '</span>') +
              '<span>Hari ini: <b>' + (p.hariIni || 0) + '</b> · Rata: <b>' + (p.rataMs ? p.rataMs + ' ms' : '-') + '</b></span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        (p.errTerakhir ? '<div style="font-size:11.5px;color:var(--bad)">Error terakhir: ' + esc(p.errTerakhir) + '</div>' : '') +
      '</div>';
    }

    function gambar() {
      el.innerHTML =
        '<div class="card" style="background:var(--primary-soft);border-color:var(--primary-line);font-size:12.5px">' +
          '<b>Failover Multi-Penyedia &amp; Mode Hybrid Kunci API</b>' +
          '<p style="color:var(--ink-2);margin-top:4px">Sistem memprioritaskan <b>Kunci Pribadi</b> Anda lalu otomatis fallback ke <b>Kunci Tim</b> milik Admin. Bila penyedia #1 kena limit 429, sistem menjedanya 10 menit dan langsung lanjut ke penyedia berikutnya. Kunci dikirim via header <code class="mono">x-goog-api-key</code> / <code class="mono">Bearer</code>, tidak pernah masuk ke Sheets/URL/log.</p>' +
        '</div>' +
        '<div style="display:grid;gap:12px;margin-top:12px">' + list.map(kartu).join('') + '</div>' +
        (o.isAdmin ? '<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-tambah>+ Tambah Penyedia OpenAI-Compatible</button></div>' : '');
    }

    function setKet(id, t, k) {
      (MODEL[id] = MODEL[id] || {}).status = t ? { t: t, k: k || '' } : null;
      var e = el.querySelector('[data-ket="' + CSS.escape(id) + '"]');
      if (e) e.innerHTML = ketModel(p_(id));
    }

    async function muatModel(p, segar) {
      MODEL[p.id] = Object.assign(MODEL[p.id] || {}, { memuat: true, status: null });
      gambar();
      var r = await o.api('ai.model', { id: p.id, muat: true, segar: !!segar });
      var m = MODEL[p.id]; m.memuat = false;
      if (r && r.success) { m.langsung = r.data.langsung || null; m.diambil = r.data.diambil; m.galat = r.data.galat || ''; }
      else m.galat = (r && r.message) || 'Gagal memuat model.';
      gambar();
    }

    async function gantiModel(p, model) {
      var lama = p.model;
      setKet(p.id, 'Menyimpan ' + model + '...', '');
      var r = await o.api('ai.simpan', { id: p.id, hanyaModel: true, model: model });
      if (!r || !r.success) { o.toast((r && r.message) || 'Gagal simpan model.', 'bad'); gambar(); return; }
      p.model = model; gambar(); o.saatBerubah();
      if (!p.punyaKunci) { setKet(p.id, 'Tersimpan: ' + model + '. Isi kunci lalu Uji.', 'ok'); return; }
      setKet(p.id, 'Menguji ' + model + '...', '');
      var u = await o.api('ai.uji', { id: p.id });
      setKet(p.id, u.success ? u.message : (u.message + (lama !== model ? ' (Sebelumnya: ' + lama + ')' : '')), u.success ? 'ok' : 'bad');
    }

    el.onclick = async function (e) {
      var naik = e.target.closest('[data-naik]'), turun = e.target.closest('[data-turun]');
      if (naik || turun) {
        var i = +(naik || turun).dataset[naik ? 'naik' : 'turun'], j = naik ? i - 1 : i + 1;
        var tmp = list[i]; list[i] = list[j]; list[j] = tmp; gambar();
        var r = await o.api('ai.simpan', { urutanIds: list.map(function (x) { return x.id; }) });
        o.toast(r.message || 'Urutan disimpan.', r.success ? 'ok' : 'bad'); o.saatBerubah(); return;
      }
      var sk = e.target.closest('[data-simpankunci]');
      if (sk) {
        var id = sk.dataset.simpankunci, mode = sk.dataset.mode;
        var inp = el.querySelector('[data-kunci="' + CSS.escape(id) + '"]');
        var v = inp.value.trim();
        if (!v) { o.toast('Tempel kunci API terlebih dahulu.', 'warn'); inp.focus(); return; }
        sk.disabled = true;
        var r2 = await o.api(mode === 'pribadi' ? 'ai.kunciPribadi' : 'ai.kunci', { id: id, nilai: v });
        sk.disabled = false; inp.value = '';
        o.toast(r2.message || 'Tersimpan.', r2.success ? 'ok' : 'bad');
        if (r2.success) { await muat(); o.saatBerubah(); }
        return;
      }
      var mu = e.target.closest('[data-muat]');
      if (mu) { muatModel(p_(mu.dataset.muat), true); return; }
      var pk = e.target.closest('[data-pakai]');
      if (pk) {
        var id2 = pk.dataset.pakai, val = el.querySelector('[data-lain="' + CSS.escape(id2) + '"] input').value.trim();
        if (val) gantiModel(p_(id2), val); return;
      }
      var uji = e.target.closest('[data-uji]');
      if (uji) {
        var id3 = uji.dataset.uji; uji.disabled = true; setKet(id3, 'Menguji koneksi...', '');
        var ru = await o.api('ai.uji', { id: id3 }); uji.disabled = false;
        setKet(id3, ru.message, ru.success ? 'ok' : 'bad');
        o.toast(ru.message, ru.success ? 'ok' : 'bad');
        return;
      }
      if (e.target.closest('[data-tambah]')) {
        var nama = prompt('Nama penyedia (mis. DeepSeek / Together AI):'); if (!nama) return;
        var ep = prompt('Endpoint dasar OpenAI-compatible (akhiran /v1):', 'https://api.deepseek.com/v1'); if (!ep) return;
        var md = prompt('ID Model bawaan:', 'deepseek-chat'); if (!md) return;
        var rt = await o.api('ai.simpan', { penyedia: nama, endpoint: ep, model: md, jenis: 'openai', aktif: true });
        o.toast(rt.message, rt.success ? 'ok' : 'bad');
        if (rt.success) { await muat(); o.saatBerubah(); }
      }
    };

    el.onchange = async function (e) {
      var s = e.target.closest('[data-model]');
      if (s) {
        var p = p_(s.dataset.model), v = s.value;
        if (v === '__lain__') {
          s.value = p.model;
          var row = el.querySelector('[data-lain="' + CSS.escape(p.id) + '"]');
          row.hidden = false; row.querySelector('input').focus(); return;
        }
        if (v !== p.model) gantiModel(p, v);
        return;
      }
      var a = e.target.closest('[data-aktif]');
      if (a) {
        var p2 = p_(a.dataset.aktif);
        var ra = await o.api('ai.simpan', { id: p2.id, penyedia: p2.penyedia, model: p2.model, endpoint: p2.endpoint, jenis: p2.jenis, batas: p2.batas, aktif: a.checked });
        o.toast(ra.message, ra.success ? 'ok' : 'bad');
        if (ra.success) { p2.aktif = a.checked; gambar(); o.saatBerubah(); } else a.checked = !a.checked;
      }
    };

    el.oninput = function (e) {
      var c = e.target.closest('[data-cari]'); if (!c) return;
      CARI[c.dataset.cari] = c.value;
      var s = el.querySelector('[data-model="' + CSS.escape(c.dataset.cari) + '"]');
      if (s) s.innerHTML = opsiModel(p_(c.dataset.cari));
    };

    async function muat(prefetched) {
      if (Array.isArray(prefetched)) { list = prefetched; }
      else {
        el.innerHTML = '<div style="padding:16px;color:var(--ink-2)">Memuat daftar penyedia AI...</div>';
        var res = await Promise.all([o.api('ai.list', {}, { fresh: true }), o.api('ai.katalog', {})]);
        if (!res[0].success) { el.innerHTML = '<div style="color:var(--bad)">' + esc(res[0].message) + '</div>'; return; }
        list = res[0].data || [];
        if (res[1] && res[1].success) kat = res[1].data;
      }
      if (!kat.urutan.length) {
        var k = await o.api('ai.katalog', {});
        if (k && k.success) kat = k.data;
      }
      gambar();
    }

    return { muat: muat };
  }

  global.AiSetup = { pasang: pasang };
})(window);