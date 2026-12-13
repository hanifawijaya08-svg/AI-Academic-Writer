/**
 * math-lab.js — Scientific & Lab Data Studio (0ms hitung deterministik lokal + SVG grafik + integrasi server).
 * Menghitung eksak: Mean, SD, RSD%, regresi linier (slope, intercept, R2, LOD, LOQ), One-Way ANOVA, outlier IQR.
 */
(function (global) {
  'use strict';

  function round(v, d) {
    if (!isFinite(v)) return null;
    var p = Math.pow(10, d === undefined ? 4 : d);
    return Math.round(v * p) / p;
  }
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; }
  function sd(a) {
    if (a.length < 2) return 0;
    var m = mean(a);
    return Math.sqrt(a.reduce(function (s, x) { return s + Math.pow(x - m, 2); }, 0) / (a.length - 1));
  }
  function outliers(a) {
    if (a.length < 4) return [];
    var s = a.slice().sort(function (x, y) { return x - y; });
    var q1 = s[Math.floor(s.length * 0.25)], q3 = s[Math.floor(s.length * 0.75)], iqr = q3 - q1;
    return a.filter(function (x) { return x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr; });
  }

  function hitungKalibrasi(rows) {
    var pts = [], xs = [], ys = [], outAll = [], maxRsd = 0;
    rows.forEach(function (r) {
      var x = Number(r.x);
      var reps = (r.replicates || []).map(Number).filter(isFinite);
      if (!isFinite(x) || !reps.length) return;
      var m = mean(reps), s = sd(reps), rsd = m ? (s / Math.abs(m)) * 100 : 0;
      if (rsd > maxRsd) maxRsd = rsd;
      var o = outliers(reps); if (o.length) outAll.push({ x: x, nilai: o });
      xs.push(x); ys.push(m);
      pts.push({ x: x, replicates: reps, n: reps.length, mean: round(m, 4), sd: round(s, 4), rsdPersen: round(rsd, 2) });
    });
    if (xs.length < 2) throw new Error('Minimal 2 titik konsentrasi untuk regresi linier.');
    var n = xs.length, mx = mean(xs), my = mean(ys), sxx = 0, syy = 0, sxy = 0;
    for (var i = 0; i < n; i++) {
      sxx += Math.pow(xs[i] - mx, 2);
      syy += Math.pow(ys[i] - my, 2);
      sxy += (xs[i] - mx) * (ys[i] - my);
    }
    if (!sxx) throw new Error('Nilai konsentrasi X tidak boleh sama semua.');
    var slope = sxy / sxx, intercept = my - slope * mx;
    var r2 = syy ? Math.pow(sxy, 2) / (sxx * syy) : 1;
    var sse = 0;
    for (var j = 0; j < n; j++) sse += Math.pow(ys[j] - (slope * xs[j] + intercept), 2);
    var syx = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
    var lod = slope ? (3.3 * syx) / Math.abs(slope) : null;
    var loq = slope ? (10 * syx) / Math.abs(slope) : null;
    return {
      tipe: 'kalibrasi', jumlahTitik: n, titik: pts,
      regresi: {
        slope: round(slope, 5), intercept: round(intercept, 5), rSquared: round(r2, 5),
        syx: round(syx, 5), lod: lod === null ? null : round(lod, 4), loq: loq === null ? null : round(loq, 4),
        persamaan: 'y = ' + round(slope, 4) + 'x ' + (intercept >= 0 ? '+ ' : '- ') + Math.abs(round(intercept, 4))
      },
      rsdMaksPersen: round(maxRsd, 2), outlierTerdeteksi: outAll,
      statusLinearitas: r2 >= 0.995 ? 'Sangat Baik (R² >= 0,995)' : (r2 >= 0.99 ? 'Baik (R² >= 0,99)' : 'Perlu Evaluasi')
    };
  }

  function hitungPerlakuan(groups) {
    var hasil = [], all = [], k = 0, N = 0;
    groups.forEach(function (g) {
      var reps = (g.replicates || []).map(Number).filter(isFinite);
      if (!reps.length) return;
      k++; N += reps.length;
      var m = mean(reps), s = sd(reps), rsd = m ? (s / Math.abs(m)) * 100 : 0;
      all = all.concat(reps);
      hasil.push({ label: g.label || ('Kelompok ' + k), n: reps.length, replicates: reps, mean: round(m, 4), sd: round(s, 4), rsdPersen: round(rsd, 2) });
    });
    if (k < 2) throw new Error('Minimal 2 kelompok perlakuan.');
    var gm = mean(all), ssb = 0, ssw = 0;
    hasil.forEach(function (h) {
      ssb += h.n * Math.pow(h.mean - gm, 2);
      h.replicates.forEach(function (v) { ssw += Math.pow(v - h.mean, 2); });
    });
    var dfb = k - 1, dfw = N - k, msb = dfb ? ssb / dfb : 0, msw = dfw ? ssw / dfw : 0;
    var fStat = msw ? msb / msw : 0;
    var best = hasil.slice().sort(function (a, b) { return b.mean - a.mean; })[0];
    return {
      tipe: 'perlakuan', jumlahKelompok: k, totalObservasi: N, kelompok: hasil,
      kelompokTertinggi: best,
      anova: { dfBetween: dfb, dfWithin: dfw, fStatistik: round(fStat, 4), msBetween: round(msb, 4), msWithin: round(msw, 4) }
    };
  }

  function renderSvgKalibrasi(res, xLabel, yLabel) {
    var pts = res.titik || [], reg = res.regresi || {};
    var maxX = Math.max.apply(null, pts.map(function (p) { return p.x; }).concat([1])) * 1.08;
    var maxY = Math.max.apply(null, pts.map(function (p) { return p.mean + p.sd; }).concat([0.1])) * 1.12;
    var px = function (x) { return 48 + (x / maxX) * 260; };
    var py = function (y) { return 155 - (y / maxY) * 130; };
    var x1 = 0, x2 = maxX * 0.96;
    var y1 = (reg.slope || 0) * x1 + (reg.intercept || 0);
    var y2 = (reg.slope || 0) * x2 + (reg.intercept || 0);
    var dots = pts.map(function (p) {
      var cx = px(p.x).toFixed(1), cy = py(p.mean).toFixed(1);
      return '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="var(--navy)" stroke="#fff" stroke-width="1.2"><title>X=' + p.x + ', Mean=' + p.mean + ' ± ' + p.sd + '</title></circle>';
    }).join('');
    return '<svg viewBox="0 0 330 185" style="width:100%;height:190px;display:block" role="img" aria-label="Grafik Kurva Kalibrasi">' +
      '<line x1="48" y1="155" x2="312" y2="155" stroke="var(--line-strong)" stroke-width="1.2"/>' +
      '<line x1="48" y1="20" x2="48" y2="155" stroke="var(--line-strong)" stroke-width="1.2"/>' +
      '<line x1="48" y1="90" x2="312" y2="90" stroke="var(--line)" stroke-dasharray="3,3"/>' +
      '<line x1="48" y1="25" x2="312" y2="25" stroke="var(--line)" stroke-dasharray="3,3"/>' +
      '<line x1="' + px(x1).toFixed(1) + '" y1="' + py(Math.max(0, y1)).toFixed(1) + '" x2="' + px(x2).toFixed(1) + '" y2="' + py(y2).toFixed(1) + '" stroke="var(--primary)" stroke-width="2.2"/>' +
      dots +
      '<text x="180" y="176" font-size="10" fill="var(--ink-2)" text-anchor="middle">' + (xLabel || 'Konsentrasi (ppm)') + '</text>' +
      '<text x="14" y="90" font-size="10" fill="var(--ink-2)" text-anchor="middle" transform="rotate(-90 14 90)">' + (yLabel || 'Absorbansi') + '</text>' +
      '<text x="42" y="158" font-size="9" fill="var(--muted)" text-anchor="end">0</text>' +
      '<text x="42" y="93" font-size="9" fill="var(--muted)" text-anchor="end">' + round(maxY / 2, 2) + '</text>' +
      '<text x="42" y="28" font-size="9" fill="var(--muted)" text-anchor="end">' + round(maxY, 2) + '</text>' +
      '<text x="306" y="146" font-size="10.5" fill="var(--primary)" font-weight="700" text-anchor="end" font-family="var(--f-mono)">R² = ' + reg.rSquared + '</text>' +
      '</svg>';
  }

  function renderSvgBar(res) {
    var groups = res.kelompok || [];
    var maxY = Math.max.apply(null, groups.map(function (g) { return g.mean + g.sd; }).concat([1])) * 1.15;
    var w = Math.min(48, Math.floor(230 / Math.max(1, groups.length)) - 10);
    var step = 250 / Math.max(1, groups.length);
    var bars = groups.map(function (g, i) {
      var bx = 52 + i * step + (step - w) / 2;
      var bh = (g.mean / maxY) * 125;
      var by = 152 - bh;
      return '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + w + '" height="' + bh.toFixed(1) + '" rx="4" fill="var(--primary)"><title>' + g.label + ': ' + g.mean + ' ± ' + g.sd + '</title></rect>' +
        '<text x="' + (bx + w / 2).toFixed(1) + '" y="168" font-size="9.5" fill="var(--ink-2)" text-anchor="middle">' + String(g.label).slice(0, 10) + '</text>' +
        '<text x="' + (bx + w / 2).toFixed(1) + '" y="' + (by - 4).toFixed(1) + '" font-size="9" fill="var(--ink)" font-weight="700" text-anchor="middle" font-family="var(--f-mono)">' + round(g.mean, 1) + '</text>';
    }).join('');
    return '<svg viewBox="0 0 330 185" style="width:100%;height:190px;display:block" role="img" aria-label="Grafik Perbandingan Perlakuan">' +
      '<line x1="48" y1="152" x2="312" y2="152" stroke="var(--line-strong)" stroke-width="1.2"/>' +
      '<line x1="48" y1="20" x2="48" y2="152" stroke="var(--line-strong)" stroke-width="1.2"/>' +
      bars + '</svg>';
  }

  function toMarkdownTable(res, judul) {
    var out = '### ' + (judul || 'Hasil Perhitungan Eksperimen') + '\n\n';
    if (res.tipe === 'kalibrasi') {
      out += '| Konsentrasi | R1 | R2 | R3 | Mean ± SD | RSD (%) |\n|---|---|---|---|---|---|\n';
      res.titik.forEach(function (p) {
        out += '| ' + p.x + ' | ' + (p.replicates[0] ?? '-') + ' | ' + (p.replicates[1] ?? '-') + ' | ' + (p.replicates[2] ?? '-') + ' | ' + p.mean + ' ± ' + p.sd + ' | ' + p.rsdPersen + '% |\n';
      });
      out += '\n**Regresi Linier:** `' + res.regresi.persamaan + '`, **R² = ' + res.regresi.rSquared + '**, **LOD = ' + res.regresi.lod + '**, **LOQ = ' + res.regresi.loq + '**, **RSD Maks = ' + res.rsdMaksPersen + '%**.\n';
    } else if (res.tipe === 'perlakuan') {
      out += '| Perlakuan | n | Mean ± SD | RSD (%) |\n|---|---|---|---|\n';
      res.kelompok.forEach(function (g) {
        out += '| ' + g.label + ' | ' + g.n + ' | ' + g.mean + ' ± ' + g.sd + ' | ' + g.rsdPersen + '% |\n';
      });
      out += '\n**One-Way ANOVA:** F(' + res.anova.dfBetween + ',' + res.anova.dfWithin + ') = ' + res.anova.fStatistik + '.\n';
    }
    return out;
  }

  global.MathLab = {
    hitungKalibrasi: hitungKalibrasi,
    hitungPerlakuan: hitungPerlakuan,
    renderSvgKalibrasi: renderSvgKalibrasi,
    renderSvgBar: renderSvgBar,
    toMarkdownTable: toMarkdownTable
  };
})(window);