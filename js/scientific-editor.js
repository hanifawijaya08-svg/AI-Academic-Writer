(function () {
  'use strict';

  var symbols = {
    kimia: [
      ['H₂O', 'Air'], ['CO₂', 'Karbon dioksida'], ['H₂SO₄', 'Asam sulfat'], ['Na⁺', 'Ion natrium'],
      ['Fe³⁺', 'Ion besi(III)'], ['SO₄²⁻', 'Ion sulfat'], ['→', 'Arah reaksi'], ['⇌', 'Kesetimbangan'],
      ['Δ', 'Pemanasan atau perubahan'], ['°C', 'Derajat Celsius'], ['µ', 'Mikro'], ['Å', 'Ångström']
    ],
    matematika: [
      ['×', 'Kali'], ['÷', 'Bagi'], ['±', 'Plus minus'], ['≈', 'Hampir sama dengan'], ['≠', 'Tidak sama dengan'],
      ['≤', 'Kurang dari atau sama dengan'], ['≥', 'Lebih dari atau sama dengan'], ['√', 'Akar kuadrat'],
      ['π', 'Pi'], ['∞', 'Tak hingga'], ['∑', 'Penjumlahan'], ['∫', 'Integral'], ['∂', 'Turunan parsial']
    ],
    statistik: [
      ['x̄', 'Rata-rata sampel'], ['μ', 'Rata-rata populasi'], ['σ', 'Simpangan baku populasi'], ['σ²', 'Varians populasi'],
      ['s²', 'Varians sampel'], ['α', 'Taraf signifikansi'], ['β', 'Beta'], ['χ²', 'Chi-kuadrat'],
      ['R²', 'Koefisien determinasi'], ['ρ', 'Rho'], ['p', 'Nilai p'], ['n', 'Ukuran sampel'], ['±', 'Plus minus']
    ],
    indeks: Array.from('₀₁₂₃₄₅₆₇₈₉₊₋⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻', function (character, index) {
      var position = index % 12;
      return [character, (index < 12 ? 'Subskrip ' : 'Superskrip ') + (position < 10 ? position : position === 10 ? 'plus' : 'minus')];
    })
  };

  var MAX_COLUMNS = 8, MAX_ROWS = 20;

  function markdownRow(cells) { return '| ' + cells.join(' | ') + ' |'; }

  function makeTable(columns, rows) {
    if (!Number.isInteger(columns) || columns < 1 || columns > MAX_COLUMNS || !Number.isInteger(rows) || rows < 1 || rows > MAX_ROWS) return '';
    var headers = Array.from({ length: columns }, function (_, index) { return 'Kolom ' + (index + 1); });
    return [markdownRow(headers), markdownRow(headers.map(function () { return '---'; }))]
      .concat(Array(rows).fill(markdownRow(headers.map(function () { return ''; })))).join('\n');
  }

  function findTableAt(text, position) {
    var before = text.slice(0, position), lines = text.split('\n');
    var cursorLine = before.split('\n').length - 1;
    var cursorOffset = position - before.lastIndexOf('\n') - 1;
    var isRow = function (textLine) { return /^\s*\|.+\|\s*$/.test(textLine); };
    if (!isRow(lines[cursorLine])) return null;
    var start = cursorLine, end = cursorLine + 1;
    while (start > 0 && isRow(lines[start - 1])) start--;
    while (end < lines.length && isRow(lines[end])) end++;
    var table = window.DocxExport.readMarkdownTable(lines, start);
    if (!table || table.next !== end) return null;
    var rows = lines.slice(start, end);
    var active = rows[cursorLine - start];
    var boundaries = (active.slice(0, cursorOffset).match(/\|/g) || []).length;
    return {
      index: start ? lines.slice(0, start).join('\n').length + 1 : 0,
      rows: rows,
      width: table.headers.length,
      row: cursorLine - start,
      column: Math.min(table.headers.length - 1, Math.max(0, boundaries - 1))
    };
  }

  function insertTableColumn(line, column, content) {
    var first = line.indexOf('|'), last = line.lastIndexOf('|');
    var cells = line.slice(first + 1, last).split('|');
    var offset = first + 1 + cells.slice(0, column).join('|').length + 1;
    cells.splice(column, 0, ' ' + content + ' ');
    return { text: line.slice(0, first + 1) + cells.join('|') + line.slice(last), offset: offset + 1 };
  }

  function blockSpacing(text, before) {
    if (!text) return '';
    if (before ? /\n[ \t]*\n[ \t]*$/.test(text) : /^[ \t]*\n[ \t]*\n/.test(text)) return '';
    return (before ? /\n[ \t]*$/.test(text) : /^[ \t]*\n/.test(text)) ? '\n' : '\n\n';
  }

  function mount(editor) {
    var category = document.getElementById('scienceSymbolKind');
    var palette = document.getElementById('scienceSymbols');
    var tableForm = document.getElementById('scienceTableForm');
    var tableStatus = document.getElementById('scienceTableStatus');

    function insert(text, start, end, highlight) {
      editor.setRangeText(text, start, end, 'end');
      editor.focus();
      if (highlight) editor.setSelectionRange(start + highlight[0], start + highlight[1]);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function renderSymbols() {
      palette.textContent = '';
      (symbols[category.value] || []).forEach(function (entry) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn science-symbol';
        button.textContent = entry[0];
        button.title = entry[1];
        button.setAttribute('aria-label', 'Sisipkan ' + entry[1] + ' (' + entry[0] + ')');
        button.onclick = function () { insert(entry[0], editor.selectionStart, editor.selectionEnd); };
        palette.appendChild(button);
      });
    }

    category.onchange = renderSymbols;
    renderSymbols();
    tableForm.onsubmit = function (event) {
      event.preventDefault();
      var table = makeTable(Number(tableForm.elements.columns.value), Number(tableForm.elements.rows.value));
      if (!table) return;
      var position = editor.selectionEnd;
      var prefix = blockSpacing(editor.value.slice(0, position), true);
      var suffix = blockSpacing(editor.value.slice(position), false) || (position === editor.value.length ? '\n\n' : '');
      insert(prefix + table + suffix, position, position, [prefix.length + 2, prefix.length + 9]);
      tableStatus.textContent = 'Tabel baru disisipkan.';
    };

    function expandTable(addColumn) {
      var table = findTableAt(editor.value, editor.selectionStart);
      if (!table) {
        tableStatus.textContent = 'Letakkan kursor di tabel Markdown dengan jumlah sel yang sama pada tiap baris.';
        return;
      }
      if (addColumn ? table.width >= MAX_COLUMNS : table.rows.length - 2 >= MAX_ROWS) {
        tableStatus.textContent = addColumn ? 'Tabel sudah memiliki batas 8 kolom.' : 'Tabel sudah memiliki batas 20 baris isi.';
        return;
      }
      var end = table.index + table.rows.join('\n').length;
      var row, anchor, selectionLength = 0;
      if (addColumn) {
        row = table.row === 1 ? 0 : table.row;
        table.rows = table.rows.map(function (line, index) {
          var content = index === 0 ? 'Kolom baru' : index === 1 ? '---' : '';
          var result = insertTableColumn(line, table.column + 1, content);
          if (index === row) { anchor = result.offset; selectionLength = content.length; }
          return result.text;
        });
      } else {
        row = Math.max(2, table.row + 1);
        table.rows.splice(row, 0, markdownRow(Array(table.width).fill('')));
        anchor = 2 + 3 * table.column;
      }
      var offset = table.rows.slice(0, row).join('\n').length + (row ? 1 : 0) + anchor;
      insert(table.rows.join('\n'), table.index, end, [offset, offset + selectionLength]);
      tableStatus.textContent = addColumn ? 'Kolom ditambahkan di kanan.' : 'Baris ditambahkan di bawah.';
    }

    document.getElementById('scienceAddTableRow').onclick = function () { expandTable(false); };
    document.getElementById('scienceAddTableColumn').onclick = function () { expandTable(true); };
  }

  window.ScientificEditor = { mount: mount };
})();
