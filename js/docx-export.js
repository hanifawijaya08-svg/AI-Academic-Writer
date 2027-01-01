/**
 * docx-export.js — Generator .DOCX (OOXML) asli 100% di browser (0 ms, tanpa CDN, tanpa kuota GAS).
 * Mendukung: Template Aktif (font, ukuran, spasi, margin cm), heading ilmiah, notasi kimia
 * subscript/superscript (Fe_2O_3, H_2SO_4, R^2, cm^-1), tabel Data Lab native Word,
 * grafik PNG dari SVG Data Lab, dan Daftar Pustaka hanging indent 1,27 cm.
 */
(function (global) {
  'use strict';

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function toUtf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(str || ''));
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(String(str || ''), 'utf8'));
    var s = unescape(encodeURIComponent(String(str || '')));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function makeZip(entries) {
    var locals = [], centrals = [], offset = 0;
    entries.forEach(function (e) {
      var nameBytes = toUtf8(e.name);
      var dataBytes = (e.data instanceof Uint8Array) ? e.data : toUtf8(e.data);
      var crc = crc32(dataBytes);
      var size = dataBytes.length;

      var lh = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034B50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // Store (uncompressed)
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      locals.push(lh, dataBytes);

      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014B50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);

      offset += lh.length + size;
    });

    var cdSize = centrals.reduce(function (s, b) { return s + b.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var total = offset + cdSize + eocd.length;
    var zip = new Uint8Array(total);
    var pos = 0;
    locals.forEach(function (b) { zip.set(b, pos); pos += b.length; });
    centrals.forEach(function (b) { zip.set(b, pos); pos += b.length; });
    zip.set(eocd, pos);
    return zip;
  }

  function xmlEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function parseMarginCm(str) {
    var nums = (String(str || '').match(/\d+(?:[.,]\d+)?/g) || []).map(function (v) {
      return Math.min(6, Math.max(1, Number(v.replace(',', '.')) || 3));
    });
    if (nums.length >= 4) return { top: nums[0], bottom: nums[1], left: nums[2], right: nums[3] };
    if (nums.length === 1) return { top: nums[0], bottom: nums[0], left: nums[0], right: nums[0] };
    return { top: 4, bottom: 3, left: 4, right: 3 };
  }

  function parseTemplateStyle(tpl) {
    var font = (tpl && tpl.Font && String(tpl.Font).trim()) || 'Times New Roman';
    var fontPt = Math.min(16, Math.max(9, Number(tpl && tpl.Ukuran_Font) || 12));
    var spasi = Math.min(2.5, Math.max(1.0, Number(String((tpl && tpl.Spasi) || '1.5').replace(',', '.')) || 1.5));
    var margin = parseMarginCm(tpl && tpl.Margin_Cm);
    return {
      font: font,
      fontPt: fontPt,
      sz: Math.round(fontPt * 2),
      lineTwip: Math.round(spasi * 240),
      spasi: spasi,
      margin: margin,
      gaya: (tpl && tpl.Gaya_Sitasi) || 'APA 7th',
      nama: (tpl && tpl.Nama_Template) || 'Standar Akademik'
    };
  }

  /** Pecah teks Markdown + notasi kimia menjadi <w:r> runs dengan bold, italic, subscript, superscript. */
  function makeRunsXml(text, baseOpts) {
    var s = String(text || '');
    var baseBold = !!(baseOpts && baseOpts.bold);
    var baseItalic = !!(baseOpts && baseOpts.italic);
    var baseColor = (baseOpts && baseOpts.color) || '';
    var baseSz = (baseOpts && baseOpts.sz) || 0;
    var baseFont = (baseOpts && baseOpts.font) || '';

    var segments = [];
    var bold = baseBold, italic = baseItalic, i = 0;
    function pushSeg(ch, align) {
      var last = segments[segments.length - 1];
      if (last && last.bold === bold && last.italic === italic && last.align === align) {
        last.text += ch;
      } else {
        segments.push({ text: ch, bold: bold, italic: italic, align: align });
      }
    }
    while (i < s.length) {
      if (s.substr(i, 2) === '**') { bold = !bold; i += 2; continue; }
      if (s[i] === '*') { italic = !italic; i += 1; continue; }
      if ((s[i] === '_' || s[i] === '^') && i > 0 && /[A-Za-z0-9\)]/.test(s[i - 1])) {
        var align = s[i] === '_' ? 'subscript' : 'superscript';
        var rest = s.slice(i + 1).match(align === 'subscript' ? /^[0-9n]+/ : /^[0-9+\-αβγ]+/);
        if (rest) {
          pushSeg(rest[0], align);
          i += 1 + rest[0].length;
          continue;
        }
      }
      pushSeg(s[i], '');
      i++;
    }
    if (!segments.length) return '<w:r><w:t></w:t></w:r>';
    return segments.map(function (seg) {
      var rpr = [];
      if (baseFont) rpr.push('<w:rFonts w:ascii="' + xmlEsc(baseFont) + '" w:hAnsi="' + xmlEsc(baseFont) + '"/>');
      if (seg.bold) rpr.push('<w:b/>');
      if (seg.italic) rpr.push('<w:i/>');
      if (baseColor) rpr.push('<w:color w:val="' + xmlEsc(baseColor) + '"/>');
      if (baseSz) rpr.push('<w:sz w:val="' + baseSz + '"/><w:szCs w:val="' + baseSz + '"/>');
      if (seg.align) rpr.push('<w:vertAlign w:val="' + seg.align + '"/>');
      return '<w:r>' + (rpr.length ? '<w:rPr>' + rpr.join('') + '</w:rPr>' : '') +
        '<w:t xml:space="preserve">' + xmlEsc(seg.text) + '</w:t></w:r>';
    }).join('');
  }

  function makePara(text, opts) {
    var o = opts || {};
    var ppr = [];
    if (o.style) ppr.push('<w:pStyle w:val="' + xmlEsc(o.style) + '"/>');
    if (o.align) ppr.push('<w:jc w:val="' + xmlEsc(o.align) + '"/>');
    if (o.indentLeft || o.hanging) {
      ppr.push('<w:ind w:left="' + (o.indentLeft || 0) + '"' + (o.hanging ? ' w:hanging="' + o.hanging + '"' : '') + '/>');
    }
    if (o.spaceBefore !== undefined || o.spaceAfter !== undefined || o.lineTwip) {
      ppr.push('<w:spacing' +
        (o.spaceBefore !== undefined ? ' w:before="' + o.spaceBefore + '"' : '') +
        (o.spaceAfter !== undefined ? ' w:after="' + o.spaceAfter + '"' : '') +
        (o.lineTwip ? ' w:line="' + o.lineTwip + '" w:lineRule="auto"' : '') + '/>');
    }
    if (o.borderBottom) {
      ppr.push('<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="1E3A5F"/></w:pBdr>');
    }
    var runs = o.rawRuns || makeRunsXml(text, o);
    return '<w:p>' + (ppr.length ? '<w:pPr>' + ppr.join('') + '</w:pPr>' : '') + runs + '</w:p>';
  }

  function markdownTableBars(line) {
    return Array.from(line.matchAll(/\\[\\|]|\|/g)).filter(function (match) { return match[0] === '|'; })
      .map(function (match) { return match.index; });
  }

  function markdownTableCells(line) {
    var text = (line || '').trim();
    var bars = markdownTableBars(text);
    if (bars.length < 2 || bars[0] !== 0 || bars[bars.length - 1] !== text.length - 1) return null;
    return bars.slice(1).map(function (end, index) { return text.slice(bars[index] + 1, end).trim().replace(/\\([\\|])/g, '$1'); });
  }

  function isTableSeparator(cells, width) {
    return cells && cells.length === width && cells.every(function (cell) { return /^:?-{3,}:?$/.test(cell); });
  }

  function readMarkdownTable(lines, start) {
    var headers = markdownTableCells(lines[start]);
    if (!headers || !isTableSeparator(markdownTableCells(lines[start + 1]), headers.length)) return null;
    var rows = [], next = start + 2;
    while (next < lines.length) {
      var cells = markdownTableCells(lines[next]);
      if (!cells || cells.length !== headers.length || isTableSeparator(markdownTableCells(lines[next + 1]), cells.length)) break;
      rows.push(cells);
      next++;
    }
    return { headers: headers, rows: rows, next: next };
  }

  function appendAcademicBlock(bodyParts, rawText, st) {
    var lines = String(rawText || '').split(/\r?\n/);
    for (var index = 0; index < lines.length; index++) {
      var t = lines[index].trim();
      if (!t) continue;
      var table = readMarkdownTable(lines, index);
      if (table) {
        bodyParts.push(makeTableXml(table.headers, table.rows, st, true));
        index = table.next - 1;
        continue;
      }
      if (/^#\s+/.test(t) || /^(ABSTRAK|ABSTRACT|BAB\s+[0-9IVX]+\b|DAFTAR\s+PUSTAKA)/i.test(t)) {
        var h1 = t.replace(/^#\s+/, '').toUpperCase();
        bodyParts.push(makePara(h1, { style: 'Heading1', align: 'center', bold: true, sz: st.sz + 4, spaceBefore: 240, spaceAfter: 120 }));
      } else if (/^##\s+/.test(t)) {
        bodyParts.push(makePara(t.replace(/^##\s+/, ''), { style: 'Heading2', bold: true, sz: st.sz + 2, spaceBefore: 200, spaceAfter: 80 }));
      } else if (/^###\s+/.test(t) || /^\d+\.\d+\s+/.test(t)) {
        bodyParts.push(makePara(t.replace(/^###\s+/, ''), { style: 'Heading3', bold: true, sz: st.sz, spaceBefore: 160, spaceAfter: 60 }));
      } else if (/^[-*]\s+/.test(t)) {
        bodyParts.push(makePara('• ' + t.replace(/^[-*]\s+/, ''), { indentLeft: 360, hanging: 180, spaceAfter: 80, lineTwip: st.lineTwip }));
      } else {
        bodyParts.push(makePara(t, { align: 'both', spaceAfter: 120, lineTwip: st.lineTwip }));
      }
    }
  }

  function makeTableXml(headers, rows, st, plainGrid) {
    var colCount = headers.length;
    var tblW = Math.max(1440, 11906 - Math.round((st.margin.left + st.margin.right) * 567));
    var colW = Math.floor(tblW / Math.max(1, colCount));
    var grid = headers.map(function () { return '<w:gridCol w:w="' + colW + '"/>'; }).join('');
    var borders = plainGrid ? '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (side) {
      return '<w:' + side + ' w:val="single" w:sz="4" w:color="000000"/>';
    }).join('') + '</w:tblBorders>' :
      '<w:tblBorders>' +
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="1E3A5F"/>' +
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="1E3A5F"/>' +
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
        '<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>' +
      '</w:tblBorders>';
    var cellMar =
      '<w:tblCellMar>' +
        '<w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/>' +
        '<w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/>' +
      '</w:tblCellMar>';
    var headRow = '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + headers.map(function (h) {
      return '<w:tc><w:tcPr><w:tcW w:w="' + colW + '" w:type="dxa"/>' + (plainGrid ? '' : '<w:shd w:val="clear" w:color="auto" w:fill="1E3A5F"/>') + '</w:tcPr>' +
        makePara(h, { bold: !plainGrid, color: plainGrid ? '' : 'FFFFFF', sz: Math.max(18, st.sz - 2), spaceAfter: 0, lineTwip: 240 }) + '</w:tc>';
    }).join('') + '</w:tr>';
    var bodyRows = rows.map(function (r, idx) {
      var fill = !plainGrid && idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      return '<w:tr>' + r.map(function (c) {
        return '<w:tc><w:tcPr><w:tcW w:w="' + colW + '" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="' + fill + '"/></w:tcPr>' +
          makePara(String(c == null ? '-' : c), { sz: Math.max(18, st.sz - 2), spaceAfter: 0, lineTwip: 240 }) + '</w:tc>';
      }).join('') + '</w:tr>';
    }).join('');
    return '<w:tbl><w:tblPr><w:tblW w:w="' + tblW + '" w:type="dxa"/>' + borders + cellMar + '</w:tblPr>' +
      '<w:tblGrid>' + grid + '</w:tblGrid>' + headRow + bodyRows + '</w:tbl>';
  }

  function makeImageDrawingXml(rId, widthPx, heightPx) {
    // 1 px at 96 dpi = 9525 EMU; target width ~13.5 cm (4860000 EMU)
    var cx = 4860000;
    var cy = Math.round(cx * (heightPx / Math.max(1, widthPx)));
    return '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/></w:pPr><w:r><w:drawing>' +
      '<wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
      '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
      '<wp:docPr id="1" name="Grafik Data Lab"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
        '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
          '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
            '<pic:nvPicPr><pic:cNvPr id="2" name="chart1.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
            '<pic:blipFill><a:blip r:embed="' + rId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
            '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
          '</pic:pic>' +
        '</a:graphicData>' +
      '</a:graphic>' +
      '</wp:inline></w:drawing></w:r></w:p>';
  }

  function svgToPngBytes(svgEl) {
    return new Promise(function (resolve) {
      if (!svgEl || typeof document === 'undefined' || typeof Image === 'undefined') { resolve(null); return; }
      try {
        var raw = svgEl.outerHTML
          .replace(/var\(--navy\)/g, '#1E3A5F')
          .replace(/var\(--primary\)/g, '#2563EB')
          .replace(/var\(--line-strong\)/g, '#CBD5E1')
          .replace(/var\(--line\)/g, '#E2E8F0')
          .replace(/var\(--ink-2\)/g, '#334155')
          .replace(/var\(--ink\)/g, '#0F172A')
          .replace(/var\(--muted\)/g, '#64748B')
          .replace(/var\(--f-mono\)/g, 'monospace');
        if (raw.indexOf('xmlns=') < 0) raw = raw.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
        var blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var img = new Image();
        img.onload = function () {
          try {
            var w = 660, h = 370;
            var cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            var ctx = cv.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            URL.revokeObjectURL(url);
            var dataUrl = cv.toDataURL('image/png');
            var b64 = dataUrl.split(',')[1] || '';
            var bin = atob(b64);
            var bytes = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            resolve({ bytes: bytes, width: w, height: h });
          } catch (e) { URL.revokeObjectURL(url); resolve(null); }
        };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      } catch (e) { resolve(null); }
    });
  }

  function buildDocxBytes(payload) {
    var p = payload || {};
    var st = parseTemplateStyle(p.template);
    var body = [];

    // 1. Naskah Utama Editor
    if (p.docText && String(p.docText).trim()) {
      appendAcademicBlock(body, p.docText, st);
    } else {
      body.push(makePara('Belum ada isi naskah di Editor.', { italic: true, color: '64748B', spaceAfter: 120 }));
    }

    // 2. Output Draf AI Terbaru (opsional)
    if (p.includeAi && p.aiDraft && String(p.aiDraft).trim()) {
      body.push(makePara('OUTPUT DRAF AI TERBARU', { bold: true, color: '1E3A5F', sz: st.sz, spaceBefore: 280, spaceAfter: 100, borderBottom: true }));
      appendAcademicBlock(body, p.aiDraft, st);
    }

    // 3. Lampiran Tabel & Grafik Data Lab (opsional)
    var hasChart = !!(p.includeLab && p.chartPng && p.chartPng.bytes && p.chartPng.bytes.length);
    if (p.includeLab && p.labResult) {
      var res = p.labResult;
      body.push(makePara('LAMPIRAN DATA LAB — ' + String(p.labTitle || 'EKSPERIMEN').toUpperCase(), {
        bold: true, color: '1E3A5F', sz: st.sz, spaceBefore: 280, spaceAfter: 80, borderBottom: true
      }));
      if (p.labCond) {
        body.push(makePara('Kondisi Eksperimen: ' + p.labCond, { italic: true, color: '475569', sz: Math.max(18, st.sz - 2), spaceAfter: 100 }));
      }
      if (res.regresi && Array.isArray(res.titik)) {
        var rowsKal = res.titik.map(function (b) {
          var reps = b.replicates || [];
          return [b.x, reps[0] !== undefined ? reps[0] : '-', reps[1] !== undefined ? reps[1] : '-', reps[2] !== undefined ? reps[2] : '-', b.mean + ' ± ' + b.sd, b.rsdPersen + '%'];
        });
        body.push(makeTableXml(['Konsentrasi (x)', 'R1', 'R2', 'R3', 'Rata-rata ± SD', 'RSD (%)'], rowsKal, st));
        body.push(makePara('**Ringkasan Regresi Eksak:** ' + res.regresi.persamaan + ' · **R^2 = ' + res.regresi.rSquared + '** · LOD = ' + res.regresi.lod + ' · LOQ = ' + res.regresi.loq + ' · RSD Maks = ' + res.rsdMaksPersen + '%', {
          sz: Math.max(18, st.sz - 2), spaceBefore: 100, spaceAfter: 120
        }));
      } else if (res.anova && Array.isArray(res.kelompok)) {
        var rowsAn = res.kelompok.map(function (k) {
          return [k.label, k.n, k.mean + ' ± ' + k.sd, k.rsdPersen + '%'];
        });
        body.push(makeTableXml(['Perlakuan', 'n', 'Rata-rata ± SD', 'RSD (%)'], rowsAn, st));
        var topTxt = res.kelompokTertinggi ? (' · Tertinggi: **' + res.kelompokTertinggi.label + ' (' + res.kelompokTertinggi.mean + ')**') : '';
        body.push(makePara('**Ringkasan One-Way ANOVA:** F(' + res.anova.dfBetween + ', ' + res.anova.dfWithin + ') = **' + res.anova.fStatistik + '**' + topTxt, {
          sz: Math.max(18, st.sz - 2), spaceBefore: 100, spaceAfter: 120
        }));
      }
      if (hasChart) body.push(makeImageDrawingXml('rIdImg1', p.chartPng.width || 660, p.chartPng.height || 370));
      if (p.labAnalysisText && String(p.labAnalysisText).trim()) {
        appendAcademicBlock(body, p.labAnalysisText, st);
      }
    }

    // 4. Daftar Pustaka Otomatis dengan Hanging Indent 1,27 cm (720 twips)
    if (p.includeBib && Array.isArray(p.pustaka) && p.pustaka.length) {
      body.push(makePara('DAFTAR PUSTAKA', { style: 'Heading1', align: 'center', bold: true, sz: st.sz + 4, spaceBefore: 320, spaceAfter: 140 }));
      var sorted = p.pustaka.slice().sort(function (a, b) { return String(a.Penulis || '').localeCompare(String(b.Penulis || '')); });
      var numbered = /IEEE|ACS|Vancouver/i.test(st.gaya);
      sorted.forEach(function (r, idx) {
        var prefix = numbered ? ('[' + (idx + 1) + '] ') : '';
        var jurnal = r.Jurnal_Penerbit ? (' *' + r.Jurnal_Penerbit + '*') : '';
        var vol = r.Volume_Issue_Hal ? (', ' + r.Volume_Issue_Hal) : '';
        var doi = r.DOI ? (' https://doi.org/' + r.DOI) : '';
        var line = prefix + (r.Penulis || 'Anonim') + ' (' + (r.Tahun || 'n.d.') + '). ' + (r.Judul || '') + '.' + jurnal + vol + '.' + doi;
        body.push(makePara(line, { align: 'left', indentLeft: 720, hanging: 720, spaceAfter: 100, lineTwip: 276 }));
      });
    }

    // Margin A4 (11906 x 16838 twips) sesuai Template Aktif (1 cm = 567 twips)
    var mTop = Math.round(st.margin.top * 567);
    var mBot = Math.round(st.margin.bottom * 567);
    var mLeft = Math.round(st.margin.left * 567);
    var mRight = Math.round(st.margin.right * 567);
    var sectPr =
      '<w:sectPr>' +
        '<w:pgSz w:w="11906" w:h="16838"/>' +
        '<w:pgMar w:top="' + mTop + '" w:right="' + mRight + '" w:bottom="' + mBot + '" w:left="' + mLeft + '" w:header="708" w:footer="708" w:gutter="0"/>' +
      '</w:sectPr>';

    var documentXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<w:body>' + body.join('') + sectPr + '</w:body>' +
      '</w:document>';

    var stylesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:docDefaults><w:rPrDefault><w:rPr>' +
          '<w:rFonts w:ascii="' + xmlEsc(st.font) + '" w:hAnsi="' + xmlEsc(st.font) + '" w:cs="' + xmlEsc(st.font) + '"/>' +
          '<w:sz w:val="' + st.sz + '"/><w:szCs w:val="' + st.sz + '"/>' +
        '</w:rPr></w:rPrDefault>' +
        '<w:pPrDefault><w:pPr><w:spacing w:line="' + st.lineTwip + '" w:lineRule="auto" w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="' + (st.sz + 4) + '"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="' + (st.sz + 2) + '"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/></w:rPr></w:style>' +
      '</w:styles>';

    var contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        (hasChart ? '<Default Extension="png" ContentType="image/png"/>' : '') +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '</Types>';

    var rootRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';

    var docRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        (hasChart ? '<Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/chart1.png"/>' : '') +
      '</Relationships>';

    var files = [
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'word/_rels/document.xml.rels', data: docRelsXml },
      { name: 'word/styles.xml', data: stylesXml },
      { name: 'word/document.xml', data: documentXml }
    ];
    if (hasChart) files.push({ name: 'word/media/chart1.png', data: p.chartPng.bytes });
    return makeZip(files);
  }

  async function downloadDocx(payload, filename) {
    var opts = Object.assign({}, payload || {});
    if (opts.includeLab && opts.svgEl && !opts.chartPng) {
      opts.chartPng = await svgToPngBytes(opts.svgEl);
    }
    var bytes = buildDocxBytes(opts);
    var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    var safeName = String(filename || 'Naskah-Ilmiah')
      .replace(/[^A-Za-z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Naskah-Ilmiah';
    if (!/\.docx$/i.test(safeName)) safeName += '.docx';
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { document.body.removeChild(a); } catch (e) { }
      URL.revokeObjectURL(url);
    }, 800);
    return { filename: safeName, size: bytes.length, hasChart: !!(opts.chartPng && opts.chartPng.bytes) };
  }

  global.DocxExport = {
    parseMarginCm: parseMarginCm,
    parseTemplateStyle: parseTemplateStyle,
    readMarkdownTable: readMarkdownTable,
    markdownTableBars: markdownTableBars,
    buildDocxBytes: buildDocxBytes,
    svgToPngBytes: svgToPngBytes,
    downloadDocx: downloadDocx
  };
})(typeof window !== 'undefined' ? window : globalThis);
