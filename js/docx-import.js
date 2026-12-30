(function () {
  'use strict';

  var libraryUrl = new URL('vendor/mammoth-1.13.1.min.js', document.currentScript.src).href;
  var loading;

  function loadLibrary() {
    if (!loading) {
      loading = new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = libraryUrl;
        script.onload = function () {
          script.remove();
          if (window.mammoth) resolve(window.mammoth);
          else reject(new Error('Pembaca Word tidak tersedia.'));
        };
        script.onerror = function () {
          script.remove();
          reject(new Error('Pembaca Word gagal dimuat. Coba lagi atau tempel teks dari Word.'));
        };
        document.head.append(script);
      }).catch(function (err) { loading = null; throw err; });
    }
    return loading;
  }

  function blocks(node, depth) {
    return Array.from(node.childNodes).map(function (child) { return markdown(child, depth); }).join('');
  }

  function tableMarkdown(node) {
    var rows = Array.from(node.rows).map(function (row) {
      return Array.from(row.cells).map(function (cell) {
        return blocks(cell, 0).trim().replace(/\s+/g, ' ').replace(/\|/g, '\\|');
      });
    });
    if (!rows.length) return '';
    var width = Math.max.apply(null, rows.map(function (row) { return row.length; }));
    if (!width) return '';
    rows.forEach(function (row) { while (row.length < width) row.push(''); });
    rows.splice(1, 0, Array(width).fill('---'));
    return rows.map(function (row) { return '| ' + row.join(' | ') + ' |'; }).join('\n') + '\n\n';
  }

  function listMarkdown(node, depth) {
    var ordered = node.tagName === 'OL';
    var start = Number(node.getAttribute('start')) || 1;
    var indent = '  '.repeat(depth);
    return Array.from(node.children).filter(function (child) { return child.tagName === 'LI'; }).map(function (item, index) {
      var children = Array.from(item.childNodes);
      var nested = children.filter(function (child) { return /^(UL|OL)$/.test(child.tagName); });
      var body = children.filter(function (child) { return !nested.includes(child); }).map(function (child) { return markdown(child, depth); }).join('').trim();
      return indent + (ordered ? (start + index) + '. ' : '- ') + body.replace(/\n+/g, '\n' + indent + '  ') + '\n' +
        nested.map(function (child) { return listMarkdown(child, depth + 1); }).join('');
    }).join('');
  }

  function markdown(node, depth) {
    if (node.nodeType === 3) return node.nodeValue;
    if (node.nodeType !== 1) return '';
    var tag = node.tagName;
    if (tag === 'TABLE') return tableMarkdown(node);
    if (tag === 'UL' || tag === 'OL') return listMarkdown(node, depth) + '\n';
    if (tag === 'BR') return '\n';
    if (/^H[1-6]$/.test(tag)) return '#'.repeat(Number(tag[1])) + ' ' + node.textContent.trim().replace(/\s+/g, ' ') + '\n\n';
    var content = blocks(node, depth);
    if (tag === 'P') return content.trim() + '\n\n';
    if (tag === 'STRONG' && content.trim()) return content.replace(/\S(?:[\s\S]*\S)?/, '**$&**');
    if (tag === 'EM' && content.trim()) return content.replace(/\S(?:[\s\S]*\S)?/, '*$&*');
    if (tag === 'SUB' && /^\d+$/.test(content)) return '_' + content;
    if (tag === 'SUP' && /^[\d+−-]+$/.test(content)) return '^' + content;
    return content;
  }

  async function read(arrayBuffer) {
    var mammoth = await loadLibrary();
    var result;
    try {
      result = await mammoth.convertToHtml({ arrayBuffer: arrayBuffer }, {
        externalFileAccess: false,
        includeEmbeddedStyleMap: false,
        styleMap: ["p[style-name='Title'] => h1:fresh", 'p.Title => h1:fresh'],
        convertImage: function () { return []; }
      });
    } catch (err) {
      throw new Error('File Word tidak dapat dibaca. Pastikan file .docx tidak rusak atau terkunci sandi.');
    }
    var template = document.createElement('template');
    template.innerHTML = result.value;
    var text = blocks(template.content, 0).trim();
    if (!text) throw new Error('Tidak ada teks yang bisa diimpor dari dokumen Word ini.');
    return text;
  }

  window.DocxImport = { read: read };
})();
