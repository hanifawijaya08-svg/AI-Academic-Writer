/**
 * api.js — Lapisan komunikasi REST GAS standar gas-scale-turbo2 (v2.4.0-turbo2).
 * Fitur paten:
 * - CORS-safe POST (Content-Type: text/plain;charset=utf-8), redirect: 'follow' (0 OPTIONS preflight)
 * - Timeout 45 dtk (baca) / 95 dtk (AI) · retry otomatis untuk BACA & SERVER_BUSY · reqId idempotensi tulis
 * - _sesudah: tulis/login + baca ulang dalam 1 eksekusi server
 * - SWR di sessionStorage per pengguna (F5 = 0 ms menunggu) · dedupe in-flight · epoch tulis
 * - Auto-batcher hingga 10 aksi baca per tick · Prefetch (idle + niat kursor/sentuh)
 * - Sliding session tokenBaru otomatis · Hangatkan ?w=app (throttle 4 mnt) · Telemetri Perf
 */
(function (global) {
  'use strict';

  var NS = 'acw:t2:';
  var _token = '';
  var _userEmail = 'anon';
  var _writeEpoch = 0;
  var _inflight = {};
  var _memCache = {};
  var _batchQueue = [];
  var _batchTimer = null;
  var _demoMode = false;
  var SEGAR_MS = 30000;

  var BACA = {};
  ('ping auth.config auth.me bootstrap skill.list ai.list ai.katalog ' +
   'ref.list tpl.list lab.list gap.list bim.list user.list rahasia.list log.list feedback.list')
    .split(/\s+/).forEach(function (a) { if (a) BACA[a] = 1; });

  var Perf = {
    logs: [],
    lastServerMs: 0,
    versiServer: '',
    record: function (action, totalMs, serverMs, cached) {
      var netMs = Math.max(0, totalMs - (serverMs || 0));
      if (serverMs != null) this.lastServerMs = serverMs;
      this.logs.push({ t: Date.now(), action: action, total: totalMs, server: serverMs || 0, net: netMs, cached: !!cached });
      if (this.logs.length > 50) this.logs.shift();
    },
    last: function () { return this.logs[this.logs.length - 1] || null; }
  };

  function getUrl() {
    var u = (global.APP_CONFIG && global.APP_CONFIG.GAS_URL) || '';
    return String(u).trim();
  }

  function isConfigured() {
    return /^https?:\/\/.+/.test(getUrl()) && getUrl().indexOf('TEMPEL_URL') < 0;
  }

  function isReadAction(action) {
    return !!BACA[action];
  }

  function hashStr(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
    return (h >>> 0).toString(36);
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var a = arguments, s = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(s, a); }, ms);
    };
  }

  function setSession(token, email) {
    var prevEmail = _userEmail;
    _token = token || '';
    _userEmail = (email || 'anon').toLowerCase();
    if (!_token || (prevEmail && prevEmail !== _userEmail)) {
      _memCache = {};
      _inflight = {};
      _writeEpoch++;
    }
    try {
      if (_token) sessionStorage.setItem(NS + 'session', JSON.stringify({ token: _token, email: _userEmail }));
      else sessionStorage.removeItem(NS + 'session');
      // Bersihkan sisa sesi lama dari localStorage jika pernah ada
      localStorage.removeItem('acw:v2:session');
    } catch (e) { }
  }

  function loadSession() {
    try {
      var raw = sessionStorage.getItem(NS + 'session');
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (s && s.token) {
        _token = s.token;
        _userEmail = s.email || 'anon';
        restoreSessionCache();
        return s;
      }
    } catch (e) { }
    return null;
  }

  function setDemoMode(on) { _demoMode = !!on; }
  function isDemoMode() { return _demoMode; }

  /* ==================== SESSIONSTORAGE SWR STORE (§4.2) ==================== */
  var saveSessionCache = debounce(function () {
    try {
      var out = {};
      Object.keys(_memCache).sort(function (a, b) {
        return (_memCache[b].t || 0) - (_memCache[a].t || 0);
      }).slice(0, 30).forEach(function (k) { out[k] = _memCache[k]; });
      sessionStorage.setItem(NS + 'swr:' + _userEmail, JSON.stringify(out));
    } catch (e) { }
  }, 600);

  function restoreSessionCache() {
    try {
      var prefix = NS + 'u:' + _userEmail + ':';
      Object.keys(sessionStorage).forEach(function (fullKey) {
        if (fullKey.indexOf(prefix) !== 0) return;
        var k = fullKey.slice(prefix.length);
        var rec = JSON.parse(sessionStorage.getItem(fullKey));
        if (rec) { rec.basi = true; _memCache[k] = rec; } // F5 tampil 0 ms data terbaru lalu revalidasi diam di latar
      });
    } catch (e) { }
  }

  var Store = {
    key: function (k) { return NS + 'u:' + _userEmail + ':' + k; },
    get: function (k) {
      if (_memCache[k]) return _memCache[k];
      try {
        var raw = sessionStorage.getItem(this.key(k));
        if (raw) {
          var parsed = JSON.parse(raw);
          _memCache[k] = parsed;
          return parsed;
        }
      } catch (e) { }
      return null;
    },
    set: function (k, data) {
      try {
        var s = JSON.stringify(data);
        var h = hashStr(s);
        var prev = this.get(k);
        var changed = !prev || prev.h !== h;
        var rec = { d: data, t: Date.now(), h: h, basi: false, tulis: false };
        _memCache[k] = rec;
        sessionStorage.setItem(this.key(k), JSON.stringify(rec));
        saveSessionCache();
        return changed;
      } catch (e) { return true; }
    },
    isFresh: function (k, ttlMs) {
      var rec = this.get(k);
      return !!(rec && !rec.basi && !rec.tulis && (Date.now() - rec.t) < (ttlMs || SEGAR_MS));
    },
    markStaleAfterWrite: function () {
      Object.keys(_memCache).forEach(function (k) {
        _memCache[k].basi = true;
        _memCache[k].tulis = true;
      });
    },
    clearUser: function () {
      _memCache = {};
      _inflight = {};
      _writeEpoch++;
      try {
        var prefix = NS + 'u:' + _userEmail + ':';
        Object.keys(sessionStorage).forEach(function (k) {
          if (k.indexOf(prefix) === 0 || k === NS + 'swr:' + _userEmail) sessionStorage.removeItem(k);
        });
      } catch (e) { }
    }
  };

  function makeReqId() {
    return 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function applyTokenRenewal(res) {
    if (res && res.tokenBaru) {
      _token = res.tokenBaru;
      try { sessionStorage.setItem(NS + 'session', JSON.stringify({ token: _token, email: _userEmail })); } catch (e) { }
    }
    if (res && res.v) Perf.versiServer = res.v;
  }

  async function rawPost(payload, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 45000) : null;
    try {
      var res = await fetch(getUrl(), {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // WAJIB anti-CORS GAS (0 OPTIONS)
        body: JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined
      });
      var txt = await res.text();
      try { return JSON.parse(txt); }
      catch (e) { return { success: false, code: 'PARSE_ERROR', message: 'Server membalas format tidak valid. Periksa URL /exec & izin deployment.' }; }
    } catch (err) {
      if (err && err.name === 'AbortError') return { success: false, code: 'TIMEOUT', message: 'Permintaan melewati batas waktu (timeout). Coba lagi.' };
      return { success: false, code: 'NETWORK', message: navigator.onLine === false ? 'Perangkat sedang offline.' : (err && err.message ? err.message : 'Gagal terhubung ke server.') };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function applySesudah(reqSesudah, resSesudah) {
    if (!Array.isArray(reqSesudah) || !Array.isArray(resSesudah)) return;
    reqSesudah.forEach(function (q, i) {
      var r = resSesudah[i];
      if (!r || !r.success) return;
      var act = Array.isArray(q) ? q[0] : q.action;
      var dat = Array.isArray(q) ? (q[1] || {}) : (q.data || {});
      var key = act === 'bootstrap' ? 'bootstrap' : (act + '|' + JSON.stringify(dat));
      Store.set(key, r.data);
    });
  }

  async function execSingle(action, data, opts) {
    opts = opts || {};
    var read = isReadAction(action);
    var timeout = opts.timeout || (read ? 45000 : 95000);
    var reqId = read ? '' : (opts.reqId || makeReqId());
    var maxTry = 3;
    var t0 = Date.now(), res;
    var body = { action: action, token: _token, data: Object.assign({}, data || {}), reqId: reqId };
    if (opts.fresh) body.data._fresh = true;
    if (opts.sesudah && opts.sesudah.length) body._sesudah = opts.sesudah;

    for (var attempt = 1; attempt <= maxTry; attempt++) {
      res = await rawPost(body, timeout);
      applyTokenRenewal(res);
      if (res && res.success) break;
      // Retry SERVER_BUSY untuk SEMUA aksi (lock gagal sebelum menulis), retry NETWORK/TIMEOUT hanya untuk BACA
      var isBusy = res && res.code === 'SERVER_BUSY';
      var isNet = res && (res.code === 'NETWORK' || res.code === 'TIMEOUT');
      var bolehUlang = isBusy || (read && isNet);
      if (!bolehUlang || attempt >= maxTry) break;
      await new Promise(function (r) { setTimeout(r, attempt * 650); });
    }

    Perf.record(action, Date.now() - t0, res && res.ms, !!(res && res.cached));
    if (res && res.success && !read && action !== 'batch') {
      Store.markStaleAfterWrite();
      if (opts.sesudah && res.sesudah) applySesudah(opts.sesudah, res.sesudah);
    }
    if (res && res.code === 'UNAUTHORIZED' && action.indexOf('auth.login') !== 0 && typeof global.onAuthExpired === 'function') {
      global.onAuthExpired(res.message);
    }
    return res;
  }

  function flushBatch() {
    var batch = _batchQueue.splice(0, 10); // §3.1 gas-scale-turbo2: maks 10 aksi baca per batch
    _batchTimer = null;
    if (!batch.length) return;
    if (batch.length === 1) {
      var one = batch[0];
      execSingle(one.action, one.data, one.opts).then(one.resolve, one.reject);
      return;
    }
    var t0 = Date.now();
    rawPost({
      action: 'batch', token: _token,
      data: { calls: batch.map(function (b) { return { action: b.action, data: b.data || {} }; }) }
    }, 45000).then(function (r) {
      applyTokenRenewal(r);
      Perf.record('batch(' + batch.length + ')', Date.now() - t0, r && r.ms, false);
      if (!r || !r.success || !r.data || !Array.isArray(r.data.results)) {
        if (r && r.code === 'UNAUTHORIZED' && typeof global.onAuthExpired === 'function') global.onAuthExpired(r.message);
        batch.forEach(function (b) { b.resolve(r || { success: false, message: 'Batch gagal.' }); });
        return;
      }
      batch.forEach(function (b, idx) { b.resolve(r.data.results[idx] || { success: false, message: 'Hasil batch kosong.' }); });
    }, function (err) {
      batch.forEach(function (b) { b.resolve({ success: false, message: String(err) }); });
    });
    if (_batchQueue.length) _batchTimer = setTimeout(flushBatch, 0);
  }

  function call(action, data, opts) {
    opts = opts || {};
    if (_demoMode && !opts.live && typeof global.DemoApi === 'function') {
      return Promise.resolve(global.DemoApi(action, data || {}, opts));
    }
    if (!isConfigured()) {
      return Promise.resolve({ success: false, message: 'URL backend GAS belum diisi di js/config.js. Gunakan Mode Demo atau isi GAS_URL dulu.' });
    }
    var read = isReadAction(action);
    if (!read) {
      _writeEpoch++;
      return execSingle(action, data, opts);
    }
    var key = _writeEpoch + '|' + action + '|' + JSON.stringify(data || {});
    if (!opts.fresh && _inflight[key]) return _inflight[key];

    var p;
    if (opts.batch !== false && _token && action !== 'bootstrap' && action !== 'ping' && action !== 'auth.config') {
      p = new Promise(function (resolve, reject) {
        _batchQueue.push({ action: action, data: data, opts: opts, resolve: resolve, reject: reject });
        if (!_batchTimer) _batchTimer = setTimeout(flushBatch, 0);
      });
    } else {
      p = execSingle(action, data, opts);
    }
    _inflight[key] = p;
    p.then(function () { delete _inflight[key]; }, function () { delete _inflight[key]; });
    return p;
  }

  /** SWR helper (§4.2): kembalikan cache lokal seketika (0 ms), revalidasi diam di latar bila basi. */
  async function swr(cacheKey, action, data, opts) {
    opts = opts || {};
    var ttl = opts.ttl != null ? opts.ttl : SEGAR_MS;
    var cached = Store.get(cacheKey);
    if (cached && !cached.tulis && !opts.fresh) {
      if (opts.onData) {
        Perf.record(action + '(SWR)', 0, 0, true);
        opts.onData(cached.d, true);
      }
      if (Store.isFresh(cacheKey, ttl)) {
        return { success: true, data: cached.d, fromCache: true };
      }
      // Revalidasi diam di latar — jangan blokir tampilan
      var ep = _writeEpoch;
      call(action, data, opts).then(function (r) {
        if (ep !== _writeEpoch || !r || !r.success) return;
        var changed = Store.set(cacheKey, r.data);
        if (opts.onData && changed) opts.onData(r.data, false);
      });
      return { success: true, data: cached.d, fromCache: true, revalidating: true };
    }
    var r = await call(action, data, opts);
    if (r && r.success) {
      var changed = Store.set(cacheKey, r.data);
      if (opts.onData && (changed || !cached)) opts.onData(r.data, false);
    }
    return r;
  }

  /** §4.4 Prefetch: saat idle (default) atau segera (niat kursor/sentuh). */
  function prefetch(daftar, segera) {
    if (_demoMode || !isConfigured() || !_token || !Array.isArray(daftar) || !daftar.length) return;
    var run = function () {
      daftar.forEach(function (x) {
        var act = Array.isArray(x) ? x[0] : x;
        var dat = Array.isArray(x) ? (x[1] || {}) : {};
        var ck = act === 'bootstrap' ? 'bootstrap' : (act + '|' + JSON.stringify(dat));
        if (Store.isFresh(ck, SEGAR_MS)) return;
        call(act, dat, { diam: true }).then(function (r) {
          if (r && r.success) Store.set(ck, r.data);
        });
      });
    };
    if (segera) run();
    else if (global.requestIdleCallback) global.requestIdleCallback(run, { timeout: 2500 });
    else setTimeout(run, 900);
  }

  /** §4.1 Hangatkan GAS (ping no-cors, maks 1x/4 menit per lingkup). */
  function hangatkan(lingkup) {
    if (_demoMode || !isConfigured()) return;
    try {
      var k = NS + 'warm:' + (lingkup || 'app');
      var t = Number(sessionStorage.getItem(k) || '0');
      if (Date.now() - t < 240000) return;
      sessionStorage.setItem(k, String(Date.now()));
      fetch(getUrl() + '?w=' + encodeURIComponent(lingkup || 'app'), { mode: 'no-cors' }).catch(function () { });
    } catch (e) { }
  }

  global.API = {
    call: call, swr: swr, prefetch: prefetch, hangatkan: hangatkan,
    Store: Store, Perf: Perf, BACA: BACA, hashStr: hashStr,
    getUrl: getUrl, isConfigured: isConfigured,
    setSession: setSession, loadSession: loadSession,
    setDemoMode: setDemoMode, isDemoMode: isDemoMode
  };
})(window);