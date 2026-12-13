/**
 * ai-setup.js — Modul Setup API AI Multi-Penyedia (Opsi A: OpenRouter OAuth PKCE + Mode Hybrid Pribadi/Tim).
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
  function b64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function ringkasSaldo(info) {
    if (!info || typeof info !== 'object') return '';
    var parts = [];
    if (info.isFreeTier === true) parts.push('Tier Gratis (:free)');
    else if (info.isFreeTier === false) parts.push('Saldo Prabayar');
    if (info.limitRemaining !== null && info.limitRemaining !== undefined && isFinite(info.limitRemaining)) {
      parts.push('Sisa batas: $' + Number(info.limitRemaining).toFixed(4));
    } else if (info.limit !== null && info.limit !== undefined && isFinite(info.limit)) {
      parts.push('Batas: $' + Number(info.limit).toFixed(4));
    }
    if (info.usage > 0 && isFinite(info.usage)) parts.push('Terpakai: $' + Number(info.usage).toFixed(4));
    return parts.join(' · ');
  }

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
      if (p.punyaKunciPribadi) return 'Memilih model di sini hanya berlaku untuk akun Anda (tidak mengubah model tim). Klik ↻ untuk daftar lengkap.';
      return 'Menampilkan rekomendasi bawaan. Klik segarkan untuk mengambil daftar langsung dari API penyedia.';
    }

    function blokOpenRouterOAuth(p) {
      if (p.preset !== 'openrouter') return '';
      if (p.punyaKunciPribadi) {
        var infoTxt = ringkasSaldo(p.oauthInfo);
        var viaBadge = p.oauthVia === 'oauth'
          ? '<span class="badge b-ok">OAuth PKCE</span>'
          : '<span class="badge b-blue">Kunci Manual</span>';
        return '<div class="or-oauth-box connected">' +
          '<div class="or-oauth-meta">' +
            '<div class="row"><b>✓ Akun OpenRouter Pribadi Terhubung</b> ' + viaBadge + '</div>' +
            '<span>Kunci tersimpan aman di server: <code class="mono">' + esc(p.kunciPribadi || p.kunci) + '</code>' +
              (infoTxt ? ' · ' + esc(infoTxt) : ' · Prioritas #1 untuk akun Anda (fallback otomatis ke Kunci Tim).') +
            '</span>' +
          '</div>' +
          '<div class="row">' +
            '<button class="btn sm" data-or-status="' + esc(p.id) + '" type="button">Cek Saldo</button>' +
            '<button class="btn sm" data-or-connect="' + esc(p.id) + '" type="button">Hubungkan Ulang</button>' +
            '<button class="btn sm danger" data-hapuskunci-pribadi="' + esc(p.id) + '" type="button">Putuskan</button>' +
          '</div>' +
        '</div>';
      }
      return '<div class="or-oauth-box">' +
        '<div class="or-oauth-meta">' +
          '<b>Hubungkan 1-Klik via Akun Gmail (OAuth PKCE OpenRouter)</b>' +
          '<span>Login pakai Gmail di OpenRouter tanpa salin API key. Akses model gratis (<code class="mono">:free</code>) maupun <b>Gemini Pro, Claude &amp; GPT</b> via saldo OpenRouter Anda. Kunci ditukar &amp; disimpan aman di server (bukan di browser).</span>' +
        '</div>' +
        '<button class="btn primary" data-or-connect="' + esc(p.id) + '" type="button">Hubungkan OpenRouter (Gmail)</button>' +
      '</div>';
    }

    function kartu(p, i) {
      var m = MODEL[p.id] || {};
      var bisaPilihModel = o.isAdmin || !!p.punyaKunciPribadi;
      var sumberBadge = p.sumberKunci === 'Pribadi'
        ? '<span class="badge b-ok">' + (p.oauthVia === 'oauth' ? 'OAuth Pribadi' : 'Kunci Pribadi') + '</span>'
        : (p.sumberKunci === 'Tim' ? '<span class="badge b-blue">Kunci Tim</span>' : '<span class="badge b-bad">Belum Ada Kunci</span>');
      var modelBadge = p.sumberModel === 'Pribadi'
        ? ' <span class="badge b-ok">Model Pribadi</span>'
        : (p.punyaKunciPribadi ? ' <span class="badge b-gray">Bisa Pilih Model</span>' : '');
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
            (o.isAdmin ? '<button class="btn sm" data-edit="' + esc(p.id) + '" type="button">Edit</button>' : '') +
            '<button class="btn sm" data-uji="' + esc(p.id) + '" type="button">Uji Koneksi</button>' +
          '</div>' +
        '</div>' +
        blokOpenRouterOAuth(p) +
        '<div class="grid-2">' +
          '<div class="field"><label>Model AI (' + esc(p.jenis === 'gemini' ? 'Gemini API' : 'OpenAI-Compatible') + ')' + modelBadge + '</label>' +
            ((m.langsung || []).length > 25 ? '<input class="input" data-cari="' + esc(p.id) + '" placeholder="Cari model..." value="' + esc(CARI[p.id] || '') + '">' : '') +
            '<div class="row" style="flex-wrap:nowrap">' +
              '<select class="select mono" data-model="' + esc(p.id) + '" ' + (bisaPilihModel ? '' : 'disabled') + '>' + opsiModel(p) + '</select>' +
              '<button class="btn sm" data-muat="' + esc(p.id) + '" title="Muat ulang daftar model" type="button">↻</button>' +
            '</div>' +
            '<div class="row" data-lain="' + esc(p.id) + '" hidden style="flex-wrap:nowrap">' +
              '<input class="input mono" placeholder="ID model persis"><button class="btn sm primary" data-pakai="' + esc(p.id) + '" type="button">Pakai</button>' +
            '</div>' +
            '<div style="font-size:11.5px;color:var(--ink-2)" data-ket="' + esc(p.id) + '">' + ketModel(p) + '</div>' +
          '</div>' +
          '<div class="field"><label>Kunci API Manual (' + (o.isAdmin ? 'Mode Hybrid: Tim / Pribadi' : 'Kunci Pribadi Anda — Opsional') + ')</label>' +
            '<div class="row" style="flex-wrap:nowrap">' +
              '<input class="input mono" type="password" data-kunci="' + esc(p.id) + '" placeholder="' + (p.punyaKunci ? esc(p.kunci) + ' (isi untuk ganti)' : 'Tempel kunci API...') + '" autocomplete="off">' +
              (o.isAdmin ? '<button class="btn sm navy" data-simpankunci="' + esc(p.id) + '" data-mode="tim" type="button">Simpan Tim</button>' : '') +
              '<button class="btn sm primary" data-simpankunci="' + esc(p.id) + '" data-mode="pribadi" type="button">Pribadi</button>' +
              (p.punyaKunciPribadi && p.preset !== 'openrouter' ? '<button class="btn sm danger" data-hapuskunci-pribadi="' + esc(p.id) + '" title="Hapus kunci pribadi" type="button">✕</button>' : '') +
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
          '<b>Failover Multi-Penyedia, OpenRouter OAuth (Login Gmail) &amp; Mode Hybrid Kunci API</b>' +
          '<p style="color:var(--ink-2);margin-top:4px">Setiap anggota tim dapat menghubungkan <b>OpenRouter 1-klik via Gmail (OAuth PKCE)</b> atau mengisi <b>Kunci Pribadi</b> untuk memilih model sendiri (termasuk model <code class="mono">:free</code>, Gemini Pro, Claude &amp; GPT). Kunci Pribadi otomatis diprioritaskan di atas <b>Kunci Tim</b>, lalu fallback otomatis jika penyedia kena limit 429 (jeda 10 mnt). Semua kunci disimpan aman di server dan dikirim via header <code class="mono">x-goog-api-key</code> / <code class="mono">Bearer</code>.</p>' +
        '</div>' +
        '<div style="display:grid;gap:12px;margin-top:12px">' + list.map(kartu).join('') + '</div>' +
        (o.isAdmin ? '<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-tambah type="button">+ Tambah Penyedia OpenAI-Compatible</button></div>' : '');
    }

    function bukaModalEdit(p) {
      var isEdit = !!p;
      var ov = document.createElement('div');
      ov.className = 'overlay';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.innerHTML =
        '<div class="dialog">' +
          '<div class="card-head">' +
            '<span class="card-title">' + (isEdit ? 'Edit Penyedia AI — ' + esc(p.penyedia) : 'Tambah Penyedia AI Baru') + '</span>' +
            '<button class="btn sm" type="button" data-close aria-label="Tutup">✕</button>' +
          '</div>' +
          '<form data-form-ai style="display:grid;gap:11px">' +
            '<div class="grid-2">' +
              '<div class="field"><label>Nama Penyedia</label><input class="input" name="penyedia" required maxlength="80" value="' + esc(isEdit ? p.penyedia : '') + '" placeholder="mis. DeepSeek / OpenAI / Together AI"></div>' +
              '<div class="field"><label>Jenis API</label>' +
                '<select class="select" name="jenis">' +
                  '<option value="openai"' + (!isEdit || p.jenis !== 'gemini' ? ' selected' : '') + '>OpenAI-Compatible (/chat/completions)</option>' +
                  '<option value="gemini"' + (isEdit && p.jenis === 'gemini' ? ' selected' : '') + '>Google Gemini API (generateContent)</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="field"><label>Endpoint Dasar (wajib diawali https://)</label><input class="input mono" name="endpoint" required value="' + esc(isEdit ? (p.endpoint || '') : 'https://api.deepseek.com/v1') + '" placeholder="https://api.openai.com/v1"></div>' +
            '<div class="field"><label>Model Bawaan Tim</label><input class="input mono" name="model" required maxlength="120" value="' + esc(isEdit ? (p.modelTim || p.model || '') : 'deepseek-chat') + '" placeholder="mis. deepseek-chat / gpt-4.1"></div>' +
            '<div class="field"><label>Catatan Kuota / Batas Harian (opsional)</label><input class="input" name="batas" maxlength="200" value="' + esc(isEdit ? (p.batas || '') : '') + '" placeholder="mis. Batas gratis 50 req/hari"></div>' +
            '<label class="chk-row"><input type="checkbox" name="aktif"' + (!isEdit || p.aktif ? ' checked' : '') + '> Aktif dalam antrean failover Multi-AI</label>' +
            '<div class="row" style="justify-content:space-between;margin-top:4px">' +
              (isEdit ? '<button class="btn sm danger" type="button" data-hapus-ai>Hapus Penyedia</button>' : '<span></span>') +
              '<div class="row">' +
                '<button class="btn" type="button" data-close>Batal</button>' +
                '<button class="btn primary" type="submit" data-simpan-ai>' + (isEdit ? 'Simpan Perubahan' : 'Tambahkan') + '</button>' +
              '</div>' +
            '</div>' +
          '</form>' +
        '</div>';

      function tutup() {
        document.removeEventListener('keydown', onEsc);
        if (ov.parentNode) ov.parentNode.removeChild(ov);
      }
      function onEsc(ev) { if (ev.key === 'Escape') tutup(); }
      document.addEventListener('keydown', onEsc);
      ov.onclick = function (ev) {
        if (ev.target === ov || ev.target.closest('[data-close]')) tutup();
      };

      var btnDel = ov.querySelector('[data-hapus-ai]');
      if (btnDel && isEdit) {
        btnDel.onclick = async function () {
          if (!confirm('Hapus penyedia "' + p.penyedia + '" beserta kunci timnya dari daftar Multi-AI?')) return;
          btnDel.disabled = true;
          var rd = await o.api('ai.hapus', { id: p.id });
          btnDel.disabled = false;
          o.toast((rd && rd.message) || 'Penyedia dihapus.', rd && rd.success ? 'ok' : 'bad');
          if (rd && rd.success) { tutup(); delete MODEL[p.id]; await muat(); o.saatBerubah(); }
        };
      }

      var frm = ov.querySelector('[data-form-ai]');
      frm.onsubmit = async function (ev) {
        ev.preventDefault();
        var btnSave = ov.querySelector('[data-simpan-ai]');
        var payload = {
          penyedia: frm.penyedia.value.trim(),
          jenis: frm.jenis.value,
          endpoint: frm.endpoint.value.trim().replace(/\/+$/, ''),
          model: frm.model.value.trim(),
          batas: frm.batas.value.trim(),
          aktif: frm.aktif.checked
        };
        if (isEdit) payload.id = p.id;
        if (!payload.penyedia || !payload.model || !/^https:\/\/[^\s]+$/.test(payload.endpoint)) {
          o.toast('Nama, model, dan endpoint https:// wajib diisi dengan benar.', 'warn');
          return;
        }
        btnSave.disabled = true;
        var rs = await o.api('ai.simpan', payload);
        btnSave.disabled = false;
        o.toast((rs && rs.message) || 'Tersimpan.', rs && rs.success ? 'ok' : 'bad');
        if (rs && rs.success) {
          tutup();
          if (isEdit) delete MODEL[p.id];
          await muat();
          o.saatBerubah();
        }
      };

      document.body.appendChild(ov);
      var firstInp = frm.querySelector('input[name="penyedia"]');
      if (firstInp) firstInp.focus();
    }

    function setKet(id, t, k) {
      (MODEL[id] = MODEL[id] || {}).status = t ? { t: t, k: k || '' } : null;
      var e = el.querySelector('[data-ket="' + CSS.escape(id) + '"]');
      if (e) e.innerHTML = ketModel(p_(id));
    }

    async function mulaiOpenRouterOAuth(p, btn) {
      if (global.API && global.API.isDemoMode && global.API.isDemoMode()) {
        if (btn) btn.disabled = true;
        var rDemo = await o.api('ai.openrouterExchange', { id: p.id, code: 'demo_auth_code_123', codeVerifier: 'a'.repeat(43) });
        if (btn) btn.disabled = false;
        o.toast((rDemo && rDemo.message) || 'Mode Demo: OpenRouter tersimulasi terhubung.', rDemo && rDemo.success ? 'ok' : 'bad');
        if (rDemo && rDemo.success) { await muat(); o.saatBerubah(); }
        return;
      }
      if (!global.crypto || !global.crypto.subtle) {
        o.toast('OAuth PKCE OpenRouter memerlukan koneksi HTTPS (buka via https://assitenpenulisanilmiah.vercel.app/).', 'bad');
        return;
      }
      if (btn) btn.disabled = true;
      try {
        var rand = new Uint8Array(32);
        global.crypto.getRandomValues(rand);
        var verifier = b64url(rand);
        var digest = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
        var challenge = b64url(new Uint8Array(digest));
        sessionStorage.setItem('acw:or_pkce', JSON.stringify({
          verifier: verifier, aiId: p.id, ts: Date.now()
        }));
        var cbUrl = location.origin + location.pathname;
        var authBase = p.oauthUrl || 'https://openrouter.ai/auth';
        location.href = authBase +
          '?callback_url=' + encodeURIComponent(cbUrl) +
          '&code_challenge=' + encodeURIComponent(challenge) +
          '&code_challenge_method=S256';
      } catch (err) {
        if (btn) btn.disabled = false;
        o.toast('Gagal memulai OAuth OpenRouter: ' + (err && err.message ? err.message : 'browser memblokir crypto/sessionStorage'), 'bad');
      }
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
      var simpanPribadi = !!p.punyaKunciPribadi;
      setKet(p.id, 'Menyimpan ' + model + (simpanPribadi ? ' (model pribadi)...' : '...'), '');
      var r = simpanPribadi
        ? await o.api('ai.modelPribadi', { id: p.id, model: model })
        : await o.api('ai.simpan', { id: p.id, hanyaModel: true, model: model });
      if (!r || !r.success) { o.toast((r && r.message) || 'Gagal simpan model.', 'bad'); gambar(); return; }
      p.model = model;
      if (simpanPribadi) p.sumberModel = 'Pribadi';
      gambar(); o.saatBerubah();
      if (!p.punyaKunci) { setKet(p.id, 'Tersimpan: ' + model + '. Isi kunci lalu Uji.', 'ok'); return; }
      setKet(p.id, 'Menguji ' + model + '...', '');
      var u = await o.api('ai.uji', { id: p.id });
      setKet(p.id, u.message || (u.success ? 'Tersambung.' : 'Gagal uji.'), u.success ? 'ok' : 'bad');
      if (!u.success && lama !== model) o.toast(u.message + ' (Model sebelumnya: ' + lama + ')', 'warn');
    }

    el.onclick = async function (e) {
      var orConn = e.target.closest('[data-or-connect]');
      if (orConn) {
        var pOr = p_(orConn.dataset.orConnect);
        if (pOr) mulaiOpenRouterOAuth(pOr, orConn);
        return;
      }
      var orStat = e.target.closest('[data-or-status]');
      if (orStat) {
        var idSt = orStat.dataset.orStatus;
        orStat.disabled = true;
        var rs = await o.api('ai.openrouterStatus', { id: idSt });
        orStat.disabled = false;
        o.toast(rs.message || 'Status diperiksa.', rs.success ? 'ok' : 'bad');
        if (rs.success && rs.data && rs.data.info) {
          var pSt = p_(idSt);
          if (pSt) { pSt.oauthInfo = Object.assign({}, pSt.oauthInfo || {}, rs.data.info); gambar(); }
        }
        return;
      }
      var delP = e.target.closest('[data-hapuskunci-pribadi]');
      if (delP) {
        var pDel = p_(delP.dataset.hapuskunciPribadi);
        if (!pDel || !confirm('Putuskan koneksi / hapus kunci pribadi ' + pDel.penyedia + '? Akun Anda akan kembali memakai kunci tim.')) return;
        delP.disabled = true;
        var rd = await o.api('ai.kunciPribadi', { id: pDel.id, nilai: '__HAPUS__' });
        delP.disabled = false;
        o.toast(rd.message || 'Kunci pribadi dihapus.', rd.success ? 'ok' : 'bad');
        if (rd.success) { await muat(); o.saatBerubah(); }
        return;
      }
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
      var ed = e.target.closest('[data-edit]');
      if (ed) {
        var pEd = p_(ed.dataset.edit);
        if (pEd) bukaModalEdit(pEd);
        return;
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
        bukaModalEdit(null);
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
        var ra = await o.api('ai.simpan', { id: p2.id, penyedia: p2.penyedia, model: p2.modelTim || p2.model, endpoint: p2.endpoint, jenis: p2.jenis, batas: p2.batas, aktif: a.checked });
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
