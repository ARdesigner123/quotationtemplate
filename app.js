(function () {
  'use strict';

    var STORAGE_KEY = 'mq-quotation-draft-v1';

  var DEFAULTS = {
    company: '',
    address: '',
    attention: '',
    quoteNo: '',
    quoteDate: '',
    tel: '',
    fax: '',
    re: '',
    gstRate: '9',
    rmPrice: 'All prices are in SGD unless stated otherwise.',
    rmPayment: '50% upon confirmation, 50% upon delivery',
    rmWarranty: '1 years',
    rmValidity: '30 days from date of quotation',
    rmLeadtime: '4 to 8 Weeks from PO confirmation',
    custDate: ''
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var page = $('#quotation');
  var rowsEl = $('#itemRows');
  var rowTpl = $('#rowTemplate');
  var adjRowsEl = $('#adjRows');
  var adjTpl = $('#adjTemplate');
  var adjOutEl = $('#adjOut');

  /* ---------------- helpers ---------------- */

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  // "2026-11-26" -> "26/11/2026"
  function formatDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? m[3] + '/' + m[2] + '/' + m[1] : (iso || '');
  }

  function defaultQuoteNo(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? 'QNO' + m[3] + m[2] + m[1] + '-B0001' : '';
  }

  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

  // $1,234 for whole numbers, $1,234.50 otherwise (forceCents always shows 2dp)
  function money(n, forceCents) {
    n = round2(n);
    var whole = Math.abs(n % 1) < 1e-9;
    var digits = forceCents || !whole ? 2 : 0;
    var s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return (n < 0 ? '-$' : '$') + s;
  }

  function autogrow(el) {
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 2 + 'px';
  }

  /* ---------------- rows ---------------- */

  function createRow(data) {
    var tr = rowTpl.content.firstElementChild.cloneNode(true);
    data = data || {};
    $('[data-col="desc"]', tr).value = data.desc || '';
    $('[data-col="unit"]', tr).value = data.unit != null ? data.unit : 'Unit';
    $('[data-col="qty"]', tr).value = data.qty || '';
    $('[data-col="price"]', tr).value = data.price || '';
    return tr;
  }

  function renumber() {
    $$('tr.item', rowsEl).forEach(function (tr, i) {
      $('.sn', tr).textContent = i + 1;
      $('.row-btn.del', tr).disabled = i === 0; // first row is permanent
    });
  }

  function readRows() {
    return $$('tr.item', rowsEl).map(function (tr) {
      return {
        desc: $('[data-col="desc"]', tr).value,
        unit: $('[data-col="unit"]', tr).value,
        qty: $('[data-col="qty"]', tr).value,
        price: $('[data-col="price"]', tr).value
      };
    });
  }

  rowsEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.row-btn');
    if (!btn) return;
    var tr = btn.closest('tr.item');
    if (btn.classList.contains('add')) {
      var row = createRow();
      tr.after(row);
      renumber();
      recalc();
      $('[data-col="desc"]', row).focus();
    } else if (btn.classList.contains('del')) {
      if (tr === rowsEl.firstElementChild) return;
      tr.remove();
      renumber();
      recalc();
    }
    save();
  });

  /* ---------------- price adjustments (+ charges / - deductions) ---------------- */

  function setSign(row, sign) {
    row.dataset.sign = sign;
    $('[data-adj="label"]', row).placeholder = sign === '-'
      ? 'Deduction, e.g. Discount voucher'
      : 'Addition, e.g. Service charge';
    $('.sign-btn.plus', row).setAttribute('aria-pressed', sign === '+');
    $('.sign-btn.minus', row).setAttribute('aria-pressed', sign === '-');
  }

  function createAdj(data) {
    var row = adjTpl.content.firstElementChild.cloneNode(true);
    data = data || {};
    setSign(row, data.sign === '+' ? '+' : '-');
    $('[data-adj="label"]', row).value = data.label || '';
    $('[data-adj="amount"]', row).value = data.amount || '';
    $('[data-adj="on"]', row).checked = !!data.on;
    return row;
  }

  function readAdjustments() {
    return $$('.adj-row', adjRowsEl).map(function (row) {
      return {
        sign: row.dataset.sign,
        label: $('[data-adj="label"]', row).value,
        amount: $('[data-adj="amount"]', row).value,
        on: $('[data-adj="on"]', row).checked
      };
    });
  }

  adjRowsEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    var row = btn.closest('.adj-row');
    if (btn.dataset.sign) {
      setSign(row, btn.dataset.sign);
    } else if (btn.classList.contains('adj-add')) {
      var next = createAdj();
      row.after(next);
      $('[data-adj="label"]', next).focus();
    } else if (btn.classList.contains('adj-del')) {
      if (row === adjRowsEl.firstElementChild) return;
      row.remove();
    }
    recalc();
    save();
  });

  /* ---------------- totals ---------------- */

  function recalc() {
    var sub = 0;
    $$('tr.item', rowsEl).forEach(function (tr) {
      var qty = num($('[data-col="qty"]', tr).value);
      var price = num($('[data-col="price"]', tr).value);
      var amt = round2(qty * price);
      sub += amt;
      $('.amt', tr).textContent = money(amt);
    });
    sub = round2(sub);
    var rate = num(field('gstRate').value);
    var gst = round2(sub * rate / 100);
    var total = round2(sub + gst);

    // extra charges (+) / deductions (-) that are ticked "Apply"
    adjOutEl.innerHTML = '';
    readAdjustments().forEach(function (adj) {
      if (!adj.on) return;
      var amt = round2(num(adj.amount));
      var signed = adj.sign === '-' ? -amt : amt;
      total = round2(total + signed);
      var tr = document.createElement('tr');
      tr.className = 'adj';
      var l = document.createElement('td');
      l.textContent = adj.label.trim() || (adj.sign === '-' ? 'Less' : 'Add');
      var v = document.createElement('td');
      v.textContent = (adj.sign === '-' ? '-' : '+') + money(amt, true);
      tr.appendChild(l);
      tr.appendChild(v);
      adjOutEl.appendChild(tr);
    });

    $('#subTotal').textContent = money(sub);
    $('#gst').textContent = money(gst, true);
    $('#grandTotal').textContent = money(total, true);
  }

  /* ---------------- file name ---------------- */

  function cleanPart(s) { return String(s || '').replace(/[^A-Za-z0-9]+/g, ''); }

  // "Associated Enterprises (S) Pte Ltd" -> "AssociatedEnterprises"
  function shortCompany(name) {
    var s = String(name || '').replace(/\([^)]*\)/g, ' ');
    var suffix = /\s+(pte\.?|ltd\.?|private|limited|llp|inc\.?|corp\.?|corporation|co\.?|company|sdn\.?|bhd\.?|plc|llc)\s*$/i;
    var prev;
    do { prev = s; s = s.replace(/[\s.,]+$/, '').replace(suffix, ''); } while (s !== prev);
    return cleanPart(s);
  }

  function fileName() {
    var parts = [cleanPart(field('quoteNo').value), cleanPart(field('re').value), shortCompany(field('company').value)]
      .filter(Boolean);
    return (parts.length ? parts.join('-') : 'Quotation') + '.pdf';
  }

  function updateFilename() { $('#filenamePreview').textContent = fileName(); }

  /* ---------------- persistence ---------------- */

  function field(name) { return $('[data-field="' + name + '"]', page); }

  function collect() {
    var data = {};
    $$('[data-field]', page).forEach(function (el) {
      data[el.dataset.field] = el.type === 'checkbox' ? el.checked : el.value;
    });
    data.rows = readRows();
    data.adjustments = readAdjustments();
    return data;
  }

  function apply(data) {
    Object.keys(DEFAULTS).forEach(function (k) {
      var el = field(k);
      if (!el) return;
      var v = data[k] != null ? data[k] : DEFAULTS[k];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
    });
    rowsEl.innerHTML = '';
    var rows = data.rows && data.rows.length ? data.rows : [{}];
    rows.forEach(function (r) { rowsEl.appendChild(createRow(r)); });
    renumber();

    var adjs = data.adjustments;
    if (!adjs && data.discount) { // drafts saved before adjustments existed
      adjs = [{ sign: '-', label: 'Discount', amount: data.discount, on: data.discountOn }];
    }
    adjRowsEl.innerHTML = '';
    (adjs && adjs.length ? adjs : [{}]).forEach(function (d) { adjRowsEl.appendChild(createAdj(d)); });

    recalc();
    updateFilename();
    requestAnimationFrame(function () { $$('textarea.autogrow', page).forEach(autogrow); });
  }

  function freshData() {
    var d = {};
    Object.keys(DEFAULTS).forEach(function (k) { d[k] = DEFAULTS[k]; });
    d.quoteDate = todayISO();
    d.quoteNo = defaultQuoteNo(d.quoteDate);
    d.rows = [{}];
    d.adjustments = [{}];
    return d;
  }

  var saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(collect())); } catch (e) { /* storage unavailable */ }
    }, 250);
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return null;
  }

  /* ---------------- events ---------------- */

  page.addEventListener('input', function (e) {
    if (e.target.matches('textarea.autogrow')) autogrow(e.target);
    recalc();
    updateFilename();
    save();
  });
  page.addEventListener('change', function () { recalc(); updateFilename(); save(); });
  window.addEventListener('resize', function () { $$('textarea.autogrow', page).forEach(autogrow); });

  $('#btnNew').addEventListener('click', function () {
    if (!confirm('Start a new quotation? The current details will be cleared.')) return;
    apply(freshData());
    save();
    window.scrollTo(0, 0);
  });

  /* ---------------- PDF export ---------------- */

  // Build a static, print-only copy of the page: inputs become plain text and controls are removed.
  function buildExportCopy() {
    var clone = page.cloneNode(true);
    clone.removeAttribute('id');
    $$('[id]', clone).forEach(function (el) { el.removeAttribute('id'); });
    clone.classList.add('export');

    var srcFields = $$('input, textarea', page);
    var dstFields = $$('input, textarea', clone);
    dstFields.forEach(function (el, i) {
      var src = srcFields[i];
      if (el.closest('.no-export')) return;
      if (el.type === 'checkbox') return;
      var value = src.value;
      if (src.dataset.format === 'date') value = formatDate(value);
      if (src.dataset.col === 'price' && value.trim() !== '') value = money(num(value));
      var div = document.createElement('div');
      div.className = ['fv'].concat(el.className.split(/\s+/).filter(function (c) { return c && c !== 'f' && c !== 'autogrow'; })).join(' ');
      div.textContent = value;
      el.replaceWith(div);
    });
    $$('.no-export', clone).forEach(function (el) { el.remove(); });
    return clone;
  }

  function capture(el) {
    return window.html2canvas(el, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      windowWidth: 1024,
      scrollX: 0,
      scrollY: 0
    });
  }

  function makePdf() {
    var jsPDF = window.jspdf.jsPDF;
    var host = document.createElement('div');
    host.className = 'export-host';
    var copy = buildExportCopy();
    host.appendChild(copy);
    document.body.appendChild(host);

    var body = copy.querySelector('.page-body');
    var footer = copy.querySelector('.page-footer');

    var imgs = $$('img', copy).map(function (img) {
      return img.complete ? Promise.resolve() : new Promise(function (r) { img.onload = img.onerror = r; });
    });

    return Promise.all(imgs).then(function () {
      var bodyTop = body.getBoundingClientRect().top;
      var breaks = $$('[data-break]', body).map(function (el) {
        return el.getBoundingClientRect().bottom - bodyTop;
      });
      return Promise.all([capture(body), capture(footer)]).then(function (c) {
        return { bodyCanvas: c[0], footerCanvas: c[1], breaks: breaks, cssWidth: body.offsetWidth };
      });
    }).then(function (r) {
      var PAGE_W = 794, PAGE_H = 1123;       // A4 in CSS px
      var TOP_CONT = 70;                     // top margin on continuation pages
      var scale = r.bodyCanvas.width / r.cssWidth;
      var footerH = r.footerCanvas.height / scale;
      var bodyH = r.bodyCanvas.height / scale;
      var usable = PAGE_H - footerH - 10;

      // choose page slices that end on a row/section boundary
      var slices = [];
      var start = 0;
      var first = true;
      while (start < bodyH - 1) {
        var room = usable - (first ? 0 : TOP_CONT);
        var end = start + room;
        if (end >= bodyH) { end = bodyH; }
        else {
          var best = 0;
          r.breaks.forEach(function (b) { if (b > start + 40 && b <= end && b > best) best = b; });
          if (best) end = best;
        }
        slices.push([start, end]);
        start = end;
        first = false;
      }

      var pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait', compress: true });
      var ptW = pdf.internal.pageSize.getWidth();
      var k = ptW / PAGE_W; // css px -> pt
      var total = slices.length;

      slices.forEach(function (s, i) {
        if (i) pdf.addPage();
        var h = s[1] - s[0];
        var c = document.createElement('canvas');
        c.width = r.bodyCanvas.width;
        c.height = Math.ceil(h * scale);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(r.bodyCanvas, 0, Math.floor(s[0] * scale), c.width, c.height, 0, 0, c.width, c.height);
        var y = i ? TOP_CONT : 0;
        pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, y * k, PAGE_W * k, h * k, undefined, 'FAST');
        pdf.addImage(r.footerCanvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, (PAGE_H - footerH) * k, PAGE_W * k, footerH * k, undefined, 'FAST');
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        pdf.text('Page  ' + (i + 1) + '/' + total, (PAGE_W - 56) * k, 47 * k, { align: 'right' });
      });

      pdf.setProperties({ title: fileName().replace(/\.pdf$/, ''), creator: 'MQuest Quotation' });
      return pdf;
    }).finally(function () {
      host.remove();
    });
  }

  function withBusy(task) {
    var busy = $('#busy');
    var btns = $$('.toolbar .btn');
    busy.hidden = false;
    btns.forEach(function (b) { b.disabled = true; });
    if (document.activeElement) document.activeElement.blur();
    return task().catch(function (err) {
      console.error(err);
      alert('Sorry, the PDF could not be created. ' + (err && err.message ? err.message : ''));
    }).finally(function () {
      busy.hidden = true;
      btns.forEach(function (b) { b.disabled = false; });
    });
  }

  $('#btnDownload').addEventListener('click', function () {
    withBusy(function () {
      return makePdf().then(function (pdf) { pdf.save(fileName()); });
    });
  });

  // Phone share sheet (WhatsApp, email, etc.) where supported
  var shareBtn = $('#btnShare');
  try {
    if (navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })) {
      shareBtn.hidden = false;
    }
  } catch (e) { /* not supported */ }
  shareBtn.addEventListener('click', function () {
    withBusy(function () {
      return makePdf().then(function (pdf) {
        var file = new File([pdf.output('blob')], fileName(), { type: 'application/pdf' });
        return navigator.share({ files: [file], title: fileName() }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          pdf.save(fileName()); // share blocked (e.g. took too long) -> plain download

        });
      });
    });
  });

  /* ---------------- init ---------------- */

  apply(load() || freshData());
})();
