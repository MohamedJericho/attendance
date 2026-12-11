/* حضور وانصراف - واجهة التطبيق */
(function () {
  'use strict';
  var L = window.Hodoor;
  var X = window.XLSXWriter;
  var STORE_KEY = 'hodoor.state.v1';
  var state = load();
  var undoStack = [];
  var view = 'today';
  var viewMonth = L.dateKey(new Date()).slice(0, 7);
  var deferredPrompt = null;

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) return L.normalizeState(JSON.parse(raw));
    } catch (err) { /* بيانات تالفة: نبدأ من جديد */ }
    return L.newState();
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      toast('مش قادر أحفظ على الجهاز. نزّل نسخة احتياطية');
      return false;
    }
  }

  function snapshot() {
    undoStack.push(JSON.stringify(state));
    if (undoStack.length > 25) undoStack.shift();
    updateUndoButton();
  }

  function undo() {
    if (!undoStack.length) return false;
    state = L.normalizeState(JSON.parse(undoStack.pop()));
    save();
    updateUndoButton();
    render();
    return true;
  }

  function updateUndoButton() {
    var btn = document.getElementById('undo-btn');
    if (!btn) return;
    if (undoStack.length) btn.removeAttribute('hidden');
    else btn.setAttribute('hidden', '');
  }

  /* ---------- أدوات واجهة ---------- */
  var toastTimer = null;
  function toast(msg, withUndo) {
    var box = document.getElementById('toast');
    var txt = document.getElementById('toast-text');
    var btn = document.getElementById('toast-undo');
    txt.textContent = msg;
    box.removeAttribute('hidden');
    if (withUndo && undoStack.length) btn.removeAttribute('hidden');
    else btn.setAttribute('hidden', '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.setAttribute('hidden', ''); }, withUndo ? 6000 : 3200);
  }

  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function closeModal() {
    var root = document.getElementById('modal-root');
    root.innerHTML = '';
    document.body.style.overflow = '';
  }

  function openModal(innerHtml) {
    var root = document.getElementById('modal-root');
    root.innerHTML = '<div class="modal-backdrop" data-act="modal-bg"><div class="modal" role="dialog" aria-modal="true">' + innerHtml + '</div></div>';
    document.body.style.overflow = 'hidden';
    var first = root.querySelector('input,button');
    if (first) setTimeout(function () { first.focus(); }, 60);
    return root.firstElementChild;
  }

  function confirmModal(opts) {
    return new Promise(function (resolve) {
      var node = openModal(
        '<h2>' + esc(opts.title) + '</h2>' +
        '<div class="body">' + opts.body + '</div>' +
        '<div class="modal-actions">' +
        '<button class="bigbtn' + (opts.danger ? ' warn' : '') + '" type="button" data-act="confirm-yes">' + esc(opts.yes || 'تأكيد') + '</button>' +
        '<button class="bigbtn secondary" type="button" data-act="confirm-no">' + esc(opts.no || 'إلغاء') + '</button>' +
        '</div>'
      );
      node.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-act]');
        if (!b) return;
        var act = b.getAttribute('data-act');
        if (act === 'confirm-yes') { closeModal(); resolve(true); }
        else if (act === 'confirm-no' || act === 'modal-bg') { closeModal(); resolve(false); }
      });
    });
  }

  function fmtHours(h) { return L.hoursFmt(h); }

  /* ---------- العرض ---------- */
  function render() {
    var viewEl = document.getElementById('view');
    var title = document.getElementById('screen-title');
    var sub = document.getElementById('screen-sub');
    document.querySelectorAll('.tab').forEach(function (t) {
      var on = t.getAttribute('data-view') === view;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var now = Date.now();
    if (view === 'today') {
      title.textContent = 'اليوم';
      sub.textContent = L.fmtDateLong(L.dateKey(new Date(now)));
      viewEl.innerHTML = viewToday(now);
    } else if (view === 'month') {
      title.textContent = 'الشهر';
      sub.textContent = L.monthLabel(viewMonth);
      viewEl.innerHTML = viewMonthHtml(now);
    } else if (view === 'workers') {
      title.textContent = 'العمال';
      var n = L.activeWorkers(state).length;
      sub.textContent = n ? n + ' عامل' : 'ضيف أول عامل';
      viewEl.innerHTML = viewWorkers();
    } else {
      title.textContent = 'إعدادات';
      sub.textContent = 'الساعات والتصدير والنسخ الاحتياطي';
      viewEl.innerHTML = viewSettings();
    }
    updateUndoButton();
    var box = document.getElementById('toast');
    if (box && !box.hasAttribute('hidden')) box.style.bottom = '';
  }

  function viewToday(now) {
    var st = L.todayStats(state, now);
    var settings = state.settings;
    var ws = L.weekStartKey(st.dateKey, settings.weekStart);
    var we = L.weekEndKey(ws);
    var weekHours = L.rangeHours(state, ws, we, now);
    if (!st.workers.length) {
      return '<div class="empty"><b>مفيش عمال لسه</b>ضيف العمال مرة واحدة، وبعد كده كل يوم تدوس دخول وخروج.' +
        '<button class="bigbtn" type="button" data-act="add-worker" style="margin-top:14px">+ إضافة عامل</button></div>';
    }
    var html = '';
    html += '<div class="stats">' +
      '<div class="stat in"><b>' + st.inside + '</b><span>جوه</span></div>' +
      '<div class="stat out"><b>' + st.outside + '</b><span>خرج</span></div>' +
      '<div class="stat hours"><b>' + fmtHours(st.hours) + '</b><span>ساعات</span></div>' +
      '<div class="stat hours"><b>' + fmtHours(st.overtime) + '</b><span>إضافي</span></div>' +
      '</div>';
    html += '<p class="muted" style="margin:0 4px 12px">ساعات الأسبوع (' + L.fmtDateShort(ws) + ' - ' + L.fmtDateShort(we) + '): <b>' + fmtHours(weekHours) + '</b></p>';
    st.workers.forEach(function (w) {
      var r = st.rows[w.id];
      var open = r && r.open;
      var pill, subline;
      if (!r) {
        pill = '<span class="pill absent">لسه مجاش</span>';
        subline = 'مفيش حضور مسجل';
      } else if (open) {
        pill = '<span class="pill in">جوه دلوقتي</span>';
        subline = 'دخل ' + L.fmtTime(r.firstIn) + ' · معتمد له ' + fmtHours(r.hours) + ' ساعة لحد دلوقتي';
      } else {
        pill = '<span class="pill out">خرج</span>';
        subline = 'دخل ' + L.fmtTime(r.firstIn) + (r.lastOut ? ' · خرج ' + L.fmtTime(r.lastOut) : '') + ' · ' + fmtHours(r.hours) + ' ساعة';
        if (r.earlyLeave) subline += ' · خرج قبل ' + (state.settings.shiftEnd || '16:30');
      }
      if (r && r.morningOt > 0) pill += '<span class="pill ot">صباحي +' + fmtHours(r.morningOt) + '</span>';
      if (r && r.eveningOt > 0) pill += '<span class="pill ot">مسائي +' + fmtHours(r.eveningOt) + '</span>';
      if (r && r.deduction > 0) pill += '<span class="pill ded">خصم ' + fmtHours(r.deduction) + '</span>';
      if (r && r.lateMinutes > 0) pill += '<span class="pill late">متأخر ' + r.lateMinutes + ' د</span>';
      if (r && r.autoClosed) subline += ' · خروج تلقائي';
      if (r && r.sessions > 1) subline += ' · ' + r.sessions + ' مرات';
      html += '<div class="wrow">' +
        '<div class="wmain">' +
        '<div class="wname">' + esc(w.name) + '</div>' +
        '<div class="wsub">' + esc(subline) + '</div>' +
        '<div class="wsub">' + pill + '</div>' +
        '</div>' +
        '<button class="tapbtn ' + (open ? 'out' : 'in') + '" type="button" data-act="toggle" data-id="' + esc(w.id) + '">' +
        (open ? 'خروج' : 'دخول') + '</button>' +
        '</div>';
    });
    if (st.absent > 0) {
      html += '<button class="bigbtn secondary" type="button" data-act="goto" data-view="workers">إدارة العمال</button>';
    }
    return html;
  }

  function viewMonthHtml(now) {
    var sum = L.monthSummary(state, viewMonth, now);
    var wages = L.wageSummary(state, viewMonth, now);
    var wageById = {};
    wages.workers.forEach(function (x) { wageById[x.workerId] = x; });
    var html = '<div class="monthbar">' +
      '<button class="iconbtn" type="button" data-act="month-prev" aria-label="الشهر السابق">‹</button>' +
      '<div class="mname">' + L.monthLabel(viewMonth) + '</div>' +
      '<button class="iconbtn" type="button" data-act="month-next" aria-label="الشهر التالي">›</button>' +
      '</div>';
    html += '<div class="card"><div class="muted">إجمالي الشهر</div>' +
      '<div class="metrics">' +
      '<div class="metric"><b>' + fmtHours(sum.totals.hours) + '</b> ساعة</div>' +
      '<div class="metric"><b>' + sum.totals.days + '</b> يوم حضور</div>' +
      '<div class="metric"><b>' + fmtHours(sum.totals.overtime) + '</b> ساعة إضافي (صباحي ' + fmtHours(sum.totals.morningOt) + ' · مسائي ' + fmtHours(sum.totals.eveningOt) + ')</div>' +
      '<div class="metric"><b>' + fmtHours(sum.totals.deductionHours) + '</b> ساعة خصم</div>' +
      '<div class="metric"><b>' + sum.totals.lateDays + '</b> يوم تأخير</div>' +
      '</div></div>';
    html += '<div class="card"><div class="card-title">أجور الشهر</div>' +
      '<div class="metrics">' +
      '<div class="metric"><b>' + L.moneyFmt(state, wages.totals.net) + '</b> صافي الإجمالي</div>' +
      '<div class="metric"><b>' + L.moneyFmt(state, wages.totals.basePay) + '</b> أساسي</div>' +
      '<div class="metric"><b>' + L.moneyFmt(state, wages.totals.otPay) + '</b> إضافي</div>' +
      '<div class="metric"><b>' + L.moneyFmt(state, wages.totals.earlyDeduction + wages.totals.manualDeductions + wages.totals.absenceCharge) + '</b> خصومات</div>' +
      '</div>' +
      ((state.categories || []).some(function (c) { return !(Number(c.dailyRate) > 0); })
        ? '<p class="muted small" style="margin-top:8px">فيه فئة يوميتها صفر، الأجور هتطلع صفر لحد ما تحددها من الإعدادات.</p>'
        : '') +
      '</div>';

    if (!sum.workers.length) {
      html += '<div class="empty"><b>مفيش عمال</b>ضيف العمال الأول من تبويب العمال.</div>';
      return html;
    }
    sum.workers.forEach(function (w) {
      html += '<div class="mcard" data-act="worker-month" data-id="' + esc(w.workerId) + '" role="button" tabindex="0">' +
        '<div class="grow">' +
        '<div class="wname">' + esc(w.name) + (w.archived ? ' <span class="pill absent">متشال</span>' : '') + '</div>' +
        '<div class="metrics">' +
        '<div class="metric"><b>' + w.days + '</b> يوم</div>' +
        (wageById[w.workerId] ? '<div class="metric"><b>' + L.moneyFmt(state, wageById[w.workerId].net) + '</b> صافي</div>' : '') +
        '<div class="metric"><b>' + fmtHours(w.hours) + '</b> ساعة</div>' +
        '<div class="metric"><b>' + fmtHours(w.overtime) + '</b> إضافي' +
        (w.overtime > 0 ? ' <span class="small">(صباحي ' + fmtHours(w.morningOt) + ' · مسائي ' + fmtHours(w.eveningOt) + ')</span>' : '') + '</div>' +
        (w.deductionHours > 0 ? '<div class="metric"><b>' + fmtHours(w.deductionHours) + '</b> ساعة خصم</div>' : '') +
        (w.lateDays ? '<div class="metric"><b>' + w.lateDays + '</b> يوم تأخير</div>' : '') +
        '</div></div>' +
        '<div class="chev">›</div>' +
        '</div>';
    });
    html += '<button class="bigbtn" type="button" data-act="export-month">تصدير الشهر Excel</button>';
    return html;
  }

  function viewWorkers() {
    var active = L.activeWorkers(state);
    var archived = state.workers.filter(function (w) { return w.archived; });
    var html = '<button class="bigbtn" type="button" data-act="add-worker">+ إضافة عامل</button><div style="height:12px"></div>';
    if (!active.length) {
      html += '<div class="empty"><b>القائمة فاضية</b>ضيف أسماء العمال مرة واحدة وبعدها التسجيل بدوسة واحدة.</div>';
    }
    active.forEach(function (w) {
      html += '<div class="wrow">' +
        '<div class="wmain">' +
        '<div class="wname">' + esc(w.name) + '</div>' +
        '<div class="wsub">' + esc(w.job || 'عامل') + '</div>' +
        '</div>' +
        '<button class="tapbtn ghost" type="button" data-act="edit-worker" data-id="' + esc(w.id) + '">تعديل</button>' +
        '<button class="tapbtn ghost" type="button" data-act="delete-worker" data-id="' + esc(w.id) + '" aria-label="حذف ' + esc(w.name) + '">حذف</button>' +
        '</div>';
    });
    if (archived.length) {
      html += '<div class="card"><div class="card-title">عمال متشالين (' + archived.length + ')</div>' +
        '<p class="muted small" style="margin-bottom:10px">سجلاتهم محفوظة في التقارير. تقدر ترجعهم في أي وقت.</p>';
      archived.forEach(function (w) {
        html += '<div class="field"><div><b>' + esc(w.name) + '</b><div class="hint">' + esc(w.job || 'عامل') + '</div></div>' +
          '<button class="tapbtn ghost" type="button" data-act="restore-worker" data-id="' + esc(w.id) + '">رجّعه</button></div>';
      });
      html += '</div>';
    }
    return html;
  }

  function viewSettings() {
    var s = state.settings;
    var months = L.availableMonths(state);
    var entries = Object.keys(state.entries).length;
    var size = 0;
    try { size = (localStorage.getItem(STORE_KEY) || '').length; } catch (e) { size = 0; }
    var html = '';
    html += '<div class="card"><div class="card-title">الشيفت والساعات</div>' +
      '<div class="field"><div><label for="set-start">بداية الشيفت</label><div class="hint">التأخير بيتحسب من الوقت ده</div></div>' +
      '<input id="set-start" type="time" data-set="shiftStart" value="' + esc(s.shiftStart || '') + '"></div>' +
      '<div class="field"><div><label for="set-end">نهاية الشيفت</label><div class="hint">اللي يمشي قبلها بيتخصم منه</div></div>' +
      '<input id="set-end" type="time" data-set="shiftEnd" value="' + esc(s.shiftEnd || '') + '"></div>' +
      '<div class="field"><div><label for="set-break">الاستراحة (دقايق)</label><div class="hint">بتتخصم من وقت الشغل</div></div>' +
      '<input id="set-break" type="number" min="0" max="240" step="5" inputmode="numeric" data-set="breakMinutes" value="' + esc(s.breakMinutes) + '"></div>' +
      '<div class="field"><div><label for="set-grace">سماح التأخير (دقايق)</label><div class="hint">التأخير بيتحسب بعد السماح</div></div>' +
      '<input id="set-grace" type="number" min="0" max="120" step="5" inputmode="numeric" data-set="graceMinutes" value="' + esc(s.graceMinutes) + '"></div>' +
      '<div class="field"><div><label for="set-ot">حساب الساعات الإضافية</label><div class="hint">' + (s.overtimeEnabled ? 'شغال' : 'مقفول') + '</div></div>' +
      '<label class="switch"><input id="set-ot" type="checkbox" data-set="overtimeEnabled"' + (s.overtimeEnabled ? ' checked' : '') + '><span></span></label></div>' +
      '<p class="muted small" style="margin-top:8px">اليوم الكامل = <b>' + fmtHours(L.fullDayHours(s)) + ' ساعة معتمدة</b> · ' +
      (s.shiftStart || '08:00') + ' لحد ' + (s.shiftEnd || '16:30') + ' ناقص ' + (Number(s.breakMinutes) || 0) +
      ' دقيقة استراحة. الساعات بتتقرب لنص ساعة لتحت، والإضافي بعد اليوم الكامل.</p>' +
      '</div>';

    html += '<div class="card"><div class="card-title">الأسبوع</div>' +
      '<div class="field"><div><label for="set-week">بداية الأسبوع</label><div class="hint">مستخدمة في حساب ساعات الأسبوع</div></div>' +
      '<select id="set-week" data-set="weekStart">' +
      [['6', 'السبت'], ['0', 'الأحد'], ['1', 'الإتنين'], ['5', 'الجمعة']].map(function (o) {
        return '<option value="' + o[0] + '"' + (String(s.weekStart) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div></div>';

    html += '<div class="card"><div class="card-title">الفئات واليوميات</div>' +
      '<p class="muted small" style="margin-bottom:10px">كل عامل بياخد يومية فئته. ساعة الإضافي = اليومية ÷ 8.</p>' +
      ((state.categories || []).length ? (state.categories || []).map(function (c) {
        var used = state.workers.filter(function (w) { return w.categoryId === c.id; }).length;
        return '<div class="field"><div><b>' + esc(c.name) + '</b><div class="hint">' + fmtHours(c.dailyRate) + ' ' + esc(s.currency || 'ج.م') +
          ' في اليوم · ساعة الإضافي ' + fmtHours(c.dailyRate / 8) + ' · ' + used + ' عامل</div></div>' +
          '<div class="row-actions"><button class="tapbtn ghost" type="button" data-act="edit-category" data-id="' + esc(c.id) + '">تعديل</button>' +
          '<button class="tapbtn ghost" type="button" data-act="delete-category" data-id="' + esc(c.id) + '">حذف</button></div></div>';
      }).join('') : '<p class="muted small">مفيش فئات لسه. ضيف فئة بيوميتها عشان الحسابات تشتغل.</p>') +
      '<button class="bigbtn secondary" type="button" data-act="add-category" style="margin-top:10px">+ إضافة فئة</button>' +
      '</div>';

    html += '<div class="card"><div class="card-title">حساب الأجور</div>' +
      '<div class="field"><div><label for="set-cur">العملة</label><div class="hint">بتظهر في الشاشات وفي ملف Excel</div></div>' +
      '<input id="set-cur" type="text" data-set="currency" value="' + esc(s.currency || 'ج.م') + '" style="width:110px;text-align:center"></div>' +
      '<div class="field"><div><label for="set-round">التقريب</label><div class="hint">في حساب الصافي</div></div>' +
      '<select id="set-round" data-set="rounding">' +
      [['nearest', 'لأقرب جنيه'], ['exact', 'بالقرش (دقيق)']].map(function (o) {
        return '<option value="' + o[0] + '"' + ((s.rounding || 'nearest') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><div><label for="set-abs">خصم الغياب</label><div class="hint">' + (s.chargeAbsence ? 'بيتخصم يومية كاملة عن كل يوم غياب' : 'مقفول') + '</div></div>' +
      '<label class="switch"><input id="set-abs" type="checkbox" data-set="chargeAbsence"' + (s.chargeAbsence ? ' checked' : '') + '><span></span></label></div>' +
      '<div class="field"><div><label for="set-rest">يوم الراحة</label><div class="hint">اليوم اللي مش بيتحسب غياب</div></div>' +
      '<select id="set-rest" data-set="restDay">' +
      ['6', '0', '1', '2', '3', '4', '5'].map(function (d, i) {
        var names = ['السبت', 'الأحد', 'الإتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة'];
        return '<option value="' + d + '"' + (String(s.restDay) === d ? ' selected' : '') + '>' + names[i] + '</option>';
      }).join('') + '</select></div>' +
      '</div>';

    html += '<div class="card"><div class="card-title">التصدير والنسخ الاحتياطي</div>' +
      '<p class="muted small" style="margin-bottom:12px">التصدير بيفتح ملف Excel فيه ورقة لكل شهر وصف لكل يوم لكل عامل.</p>' +
      '<button class="bigbtn" type="button" data-act="export-month">تصدير شهر ' + L.monthLabel(viewMonth) + ' (Excel)</button>' +
      '<div style="height:10px"></div>' +
      '<button class="bigbtn secondary" type="button" data-act="export-all">تصدير كل الشهور (Excel)</button>' +
      '<div style="height:10px"></div>' +
      '<button class="bigbtn secondary" type="button" data-act="backup">نسخة احتياطية كاملة (ملف)</button>' +
      '<div style="height:10px"></div>' +
      '<button class="bigbtn secondary" type="button" data-act="restore">استرجاع نسخة احتياطية</button>' +
      '<input id="restore-input" type="file" accept=".json,application/json" hidden>' +
      '</div>';

    html += '<div class="card"><div class="card-title">البيانات على الجهاز</div>' +
      '<div class="metrics" style="margin-bottom:8px">' +
      '<div class="metric"><b>' + L.activeWorkers(state).length + '</b> عامل</div>' +
      '<div class="metric"><b>' + entries + '</b> يوم مسجل</div>' +
      '<div class="metric"><b>' + Math.max(1, Math.round(size / 1024)) + '</b> كيلوبايت</div>' +
      '</div>' +
      '<p class="muted small">كل حاجة متخزنة على الموبايل نفسه، والتطبيق شغال بدون نت. نزّل نسخة احتياطية كل فترة عشان تبقى في أمان.</p>' +
      (deferredPrompt ? '<button class="bigbtn secondary" type="button" data-act="install" style="margin-top:10px">ثبّت التطبيق على الشاشة</button>' : '') +
      '<button class="bigbtn warn" type="button" data-act="wipe" style="margin-top:10px">مسح كل البيانات</button>' +
      '</div>';

    html += '<div class="card"><div class="card-title">عن التطبيق</div>' +
      '<p class="muted small">حضور وانصراف · النسخة 1.0<br>بياناتك على جهازك، مفيش حساب ومفيش سيرفر. ' +
      'عدد الشهور المسجلة: ' + months.length + '.</p></div>';
    return html;
  }

  /* ---------- تصدير Excel ---------- */
  function buildMonthWorkbook(months) {
    return window.HodoorExport.buildMonthWorkbook(L, X, state, months, Date.now());
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 5000);
  }

  function exportMonth(month) {
    try {
      var bytes = buildMonthWorkbook([month]);
      var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      downloadBlob(blob, 'حضور-' + month + '.xlsx');
      toast('تم تصدير ' + L.monthLabel(month) + ' كملف Excel');
    } catch (err) {
      toast('التصدير فشل: ' + err.message);
    }
  }

  function exportAll() {
    var months = L.availableMonths(state);
    try {
      var bytes = buildMonthWorkbook(months);
      var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      downloadBlob(blob, 'حضور-كل-الشهور.xlsx');
      toast('تم تصدير ' + months.length + ' شهر');
    } catch (err) {
      toast('التصدير فشل: ' + err.message);
    }
  }

  function backup() {
    var text = L.serialize(state);
    var blob = new Blob([text], { type: 'application/json' });
    var d = new Date();
    downloadBlob(blob, 'نسخة-احتياطية-حضور-' + L.dateKey(d) + '.json');
    toast('نزلت نسخة احتياطية كاملة');
  }

  /* ---------- إجراءات ---------- */
  function toggleWorker(id) {
    var w = L.findWorker(state, id);
    if (!w) return;
    var open = L.openEntry(state, id);
    var now = Date.now();
    if (open) {
      snapshot();
      var r = L.checkOut(state, id, now);
      save();
      render();
      if (r.ok) toast('تم تسجيل خروج ' + w.name + ' ' + L.fmtTime(r.entry.outTs), true);
      else toast(r.error);
    } else {
      snapshot();
      var r2 = L.checkIn(state, id, now);
      save();
      render();
      if (r2.ok) {
        var msg = 'تم تسجيل دخول ' + w.name + ' ' + L.fmtTime(r2.entry.inTs);
        if (r2.closedPrevious) msg += ' (قفلت يوم ' + L.fmtDateShort(r2.closedPrevious.dateKey) + ' تلقائي)';
        toast(msg, true);
      } else toast(r2.error);
    }
  }

  function workerForm(worker) {
    var isEdit = !!worker;
    var node = openModal(
      '<h2>' + (isEdit ? 'تعديل عامل' : 'إضافة عامل') + '</h2>' +
      '<div class="body">' +
      '<label class="small muted" for="wf-name">الاسم</label>' +
      '<input id="wf-name" type="text" value="' + esc(isEdit ? worker.name : '') + '" placeholder="مثال: أحمد محمود" autocomplete="off">' +
      '<div style="height:12px"></div>' +
      '<label class="small muted" for="wf-job">الوظيفة (اختياري)</label>' +
      '<input id="wf-job" type="text" value="' + esc(isEdit ? (worker.job || '') : '') + '" placeholder="مثال: ميكانيكي" autocomplete="off">' +
      '<div style="height:12px"></div>' +
      '<label class="small muted" for="wf-cat">الفئة (اليومية)</label>' +
      '<select id="wf-cat" style="width:100%">' +
      '<option value="">بدون فئة</option>' +
      (state.categories || []).map(function (c) {
        var on = isEdit && worker.categoryId === c.id;
        return '<option value="' + esc(c.id) + '"' + (on ? ' selected' : '') + '>' + esc(c.name) + ' · ' + fmtHours(c.dailyRate) + ' ' + esc(state.settings.currency || 'ج.م') + ' في اليوم</option>';
      }).join('') +
      '</select>' +
      (isEdit ? '<div class="hint small muted" style="margin-top:6px">لو غيّرت الفئة، اليومية الجديدة بتبدأ من النهاردة.</div>' : '') +
      '</div>' +
      '<div class="modal-actions">' +
      '<button class="bigbtn" type="button" data-act="wf-save">' + (isEdit ? 'حفظ التعديل' : 'إضافة') + '</button>' +
      '<button class="bigbtn secondary" type="button" data-act="modal-bg">إلغاء</button>' +
      '</div>'
    );
    node.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'modal-bg') { closeModal(); return; }
      if (act !== 'wf-save') return;
      var name = node.querySelector('#wf-name').value;
      var job = node.querySelector('#wf-job').value;
      var catSel = node.querySelector('#wf-cat');
      var categoryId = catSel ? catSel.value : '';
      var res = isEdit ? L.updateWorker(state, worker.id, name, job, categoryId) : L.addWorker(state, name, job, categoryId);
      if (!res.ok) { toast(res.error); return; }
      save();
      closeModal();
      render();
      toast(isEdit ? 'تم تعديل ' + res.worker.name : 'تمت إضافة ' + res.worker.name, true);
    });
    node.querySelector('#wf-name').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); node.querySelector('[data-act="wf-save"]').click(); }
    });
  }

  function deleteWorker(id) {
    var w = L.findWorker(state, id);
    if (!w) return;
    var count = Object.keys(state.entries).filter(function (k) { return state.entries[k].workerId === id; }).length;
    confirmModal({
      title: 'حذف ' + w.name + '؟',
      body: '<p>هيتشال من قائمة العمال، و<strong>سجلاته القديمة هتفضل محفوظة</strong> في تقارير الشهور' +
        (count ? ' (' + count + ' يوم مسجل)' : '') + '.</p><p class="muted small">تقدر ترجّعه من "عمال متشالين" أو دوس تراجع.</p>',
      yes: 'احذف',
      no: 'رجوع',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      snapshot();
      L.archiveWorker(state, id);
      save();
      render();
      toast('تم حذف ' + w.name + ' من القائمة', true);
    });
  }

  function workerMonthModal(id) {
    var w = L.findWorker(state, id);
    if (!w) return;
    var sum = L.monthSummary(state, viewMonth, Date.now());
    var target = null;
    sum.workers.forEach(function (x) { if (x.workerId === id) target = x; });
    var rows = target ? target.rows : [];
    var html = '<h2>' + esc(w.name) + ' · ' + L.monthLabel(viewMonth) + '</h2>';
    if (!rows.length) {
      html += '<div class="body muted">مفيش حضور مسجل في الشهر ده.</div>';
    } else {
      var weeks = L.weeksOfMonth(state, viewMonth);
      var byWeek = {};
      rows.forEach(function (r) {
        var wk = L.weekStartKey(r.dateKey, state.settings.weekStart);
        (byWeek[wk] = byWeek[wk] || []).push(r);
      });
      html += '<div class="body">';
      weeks.forEach(function (wk) {
        var list = byWeek[wk.start];
        if (!list || !list.length) return;
        var hours = list.reduce(function (n, r) { return n + r.hours; }, 0);
        html += '<div class="card" style="margin-bottom:10px"><div class="card-title" style="font-size:16px">أسبوع ' +
          L.fmtDateShort(wk.start) + ' - ' + L.fmtDateShort(wk.end) + ' · <span class="muted">' + fmtHours(hours) + ' ساعة</span></div>' +
          '<table class="grid"><thead><tr><th>اليوم</th><th>دخول</th><th>خروج</th><th>ساعات</th><th>إضافي ص</th><th>إضافي م</th><th>خصم</th></tr></thead><tbody>' +
          list.map(function (r) {
            return '<tr><td>' + L.fmtDateShort(r.dateKey) + '<div class="muted small">' + r.weekday + '</div></td>' +
              '<td class="num">' + (r.firstIn ? L.fmtTime(r.firstIn) : '-') + '</td>' +
              '<td class="num">' + (r.lastOut ? L.fmtTime(r.lastOut) : 'مفتوح') + '</td>' +
              '<td class="num">' + fmtHours(r.regular) + '</td>' +
              '<td class="num">' + (r.morningOt ? fmtHours(r.morningOt) : '-') + '</td>' +
              '<td class="num">' + (r.eveningOt ? fmtHours(r.eveningOt) : '-') + '</td>' +
              '<td class="num">' + (r.deduction ? '-' + fmtHours(r.deduction) : '-') + '</td></tr>';
          }).join('') + '</tbody></table></div>';
      });
      html += '</div>';
    }
    var wg = null;
    L.wageSummary(state, viewMonth, Date.now()).workers.forEach(function (x) { if (x.workerId === id) wg = x; });
    if (wg) {
      html += '<div class="card"><div class="card-title">الأجر</div><div class="metrics">' +
        '<div class="metric"><b>' + L.moneyFmt(state, wg.net) + '</b> الصافي</div>' +
        '<div class="metric"><b>' + L.moneyFmt(state, wg.basePay) + '</b> أساسي</div>' +
        '<div class="metric"><b>' + L.moneyFmt(state, wg.otPay) + '</b> إضافي ' + fmtHours(wg.otHours) + ' س</div>' +
        '<div class="metric"><b>' + L.moneyFmt(state, wg.earlyDeduction) + '</b> خصم مشي بدري</div>' +
        '<div class="metric"><b>' + L.moneyFmt(state, wg.manualDeductions) + '</b> خصومات يدوية</div>' +
        (wg.absentDays ? '<div class="metric"><b>' + L.moneyFmt(state, wg.absenceCharge) + '</b> غياب ' + wg.absentDays + ' يوم</div>' : '') +
        '</div><p class="muted small" style="margin-top:8px">' + esc(wg.categoryName) + ' · اليومية ' + fmtHours(wg.dailyRate) +
        ' · ساعة الإضافي ' + fmtHours(wg.dailyRate / 8) + '</p></div>';
      html += '<div class="card"><div class="card-title">خصومات يدوية</div>' +
        (wg.manualList.length ? wg.manualList.map(function (d) {
          return '<div class="field"><div><b>' + L.moneyFmt(state, d.amount) + '</b><div class="hint">' +
            esc(d.reason || 'بدون سبب') + ' · ' + L.fmtDateShort(d.dateKey) + '</div></div>' +
            '<button class="tapbtn ghost" type="button" data-act="remove-deduction" data-id="' + esc(d.id) + '">حذف</button></div>';
        }).join('') : '<p class="muted small">مفيش خصومات في الشهر ده.</p>') +
        '<button class="bigbtn secondary" type="button" data-act="add-deduction" data-id="' + esc(id) + '" style="margin-top:10px">+ إضافة خصم</button></div>';
    }

    html += '<div class="modal-actions"><button class="bigbtn secondary" type="button" data-act="modal-bg">قفل</button></div>';
    openModal(html);
  }

  function wipeAll() {
    confirmModal({
      title: 'مسح كل البيانات؟',
      body: '<p>هيتم مسح كل العمال وكل سجلات الحضور من الجهاز.</p><p class="muted small">لو محتاج البيانات، نزّل نسخة احتياطية الأول.</p>',
      yes: 'امسح كل حاجة',
      no: 'إلغاء',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      return confirmModal({
        title: 'متأكد؟ مفيش رجوع بعد كده',
        body: '<p>الخطوة دي بتفضي كل حاجة.</p>',
        yes: 'أيوه امسح',
        no: 'لا خلاص',
        danger: true
      });
    }).then(function (ok2) {
      if (!ok2) return;
      snapshot();
      state = L.newState();
      save();
      render();
      toast('تم المسح', true);
    });
  }

  function restoreFromFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = L.parseBackup(String(reader.result || ''));
      if (!parsed.ok) { toast(parsed.error); return; }
      confirmModal({
        title: 'استرجاع نسخة',
        body: '<p>الملف فيه <b>' + parsed.workers + '</b> عامل و<b>' + parsed.entries + '</b> يوم مسجل.</p>' +
          '<p class="muted small">"استبدال" بيمسح الحالي ويحط اللي في الملف. "دمج" بيضيف اللي مش موجود ويحتفظ بالحالي.</p>',
        yes: 'استبدال',
        no: 'دمج',
        danger: false
      }).then(function (replace) {
        snapshot();
        if (replace) state = parsed.state;
        else state = L.mergeStates(state, parsed.state);
        save();
        view = 'today';
        render();
        toast(replace ? 'تم استرجاع النسخة' : 'تم دمج النسخة', true);
      });
    };
    reader.readAsText(file);
  }

  /* ---------- أحداث ---------- */
  function categoryForm(cat) {
    var isEdit = !!cat;
    var node = openModal(
      '<h2>' + (isEdit ? 'تعديل فئة' : 'إضافة فئة') + '</h2>' +
      '<div class="body">' +
      '<label class="small muted" for="cf-name">اسم الفئة</label>' +
      '<input id="cf-name" type="text" value="' + esc(isEdit ? cat.name : '') + '" placeholder="مثال: نجار" autocomplete="off">' +
      '<div style="height:12px"></div>' +
      '<label class="small muted" for="cf-rate">اليومية (' + esc(state.settings.currency || 'ج.م') + ')</label>' +
      '<input id="cf-rate" type="number" min="0" step="10" inputmode="decimal" value="' + esc(isEdit ? cat.dailyRate : '') + '" placeholder="240">' +
      '<p class="muted small" style="margin-top:8px">ساعة الإضافي = اليومية ÷ 8.</p>' +
      '</div>' +
      '<div class="modal-actions">' +
      '<button class="bigbtn" type="button" data-act="cf-save">' + (isEdit ? 'حفظ' : 'إضافة') + '</button>' +
      '<button class="bigbtn secondary" type="button" data-act="modal-bg">إلغاء</button>' +
      '</div>'
    );
    node.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'modal-bg') { closeModal(); return; }
      if (act !== 'cf-save') return;
      var name = node.querySelector('#cf-name').value;
      var rate = node.querySelector('#cf-rate').value;
      snapshot();
      var res = isEdit ? L.updateCategory(state, cat.id, name, rate) : L.addCategory(state, name, rate);
      if (!res.ok) { undoStack.pop(); updateUndoButton(); toast(res.error); return; }
      save();
      closeModal();
      render();
      toast('تم الحفظ', true);
    });
  }

  function deductionForm(workerId) {
    var w = L.findWorker(state, workerId);
    var node = openModal(
      '<h2>خصم على ' + esc(w ? w.name : '') + '</h2>' +
      '<div class="body">' +
      '<label class="small muted" for="df-amount">المبلغ (' + esc(state.settings.currency || 'ج.م') + ')</label>' +
      '<input id="df-amount" type="number" min="1" step="5" inputmode="decimal" placeholder="50">' +
      '<div style="height:12px"></div>' +
      '<label class="small muted" for="df-reason">السبب</label>' +
      '<input id="df-reason" type="text" placeholder="مثال: غياب بدون إذن" autocomplete="off">' +
      '</div>' +
      '<div class="modal-actions">' +
      '<button class="bigbtn" type="button" data-act="df-save">إضافة الخصم</button>' +
      '<button class="bigbtn secondary" type="button" data-act="modal-bg">إلغاء</button>' +
      '</div>'
    );
    node.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'modal-bg') { closeModal(); return; }
      if (act !== 'df-save') return;
      var amount = node.querySelector('#df-amount').value;
      var reason = node.querySelector('#df-reason').value;
      snapshot();
      var res = L.addDeduction(state, workerId, amount, reason);
      if (!res.ok) { undoStack.pop(); updateUndoButton(); toast(res.error); return; }
      save();
      render();
      workerMonthModal(workerId);
      toast('تم إضافة خصم ' + L.moneyFmt(state, res.deduction.amount), true);
    });
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');
    if (act === 'modal-bg') {
      if (ev.target === t) closeModal();
      return;
    }
    if (act === 'goto') { view = t.getAttribute('data-view'); render(); return; }
    if (act === 'toggle') { toggleWorker(t.getAttribute('data-id')); return; }
    if (act === 'add-worker') { workerForm(null); return; }
    if (act === 'edit-worker') { var w = L.findWorker(state, t.getAttribute('data-id')); if (w) workerForm(w); return; }
    if (act === 'delete-worker') { deleteWorker(t.getAttribute('data-id')); return; }
    if (act === 'restore-worker') {
      var id = t.getAttribute('data-id');
      snapshot();
      L.restoreWorker(state, id);
      save(); render(); toast('رجع للقائمة', true); return;
    }
    if (act === 'month-prev') { viewMonth = L.shiftMonth(viewMonth, -1); render(); return; }
    if (act === 'month-next') { viewMonth = L.shiftMonth(viewMonth, 1); render(); return; }
    if (act === 'worker-month') { workerMonthModal(t.getAttribute('data-id')); return; }
    if (act === 'add-category') { categoryForm(null); return; }
    if (act === 'edit-category') { categoryForm(L.findCategory(state, t.getAttribute('data-id'))); return; }
    if (act === 'delete-category') {
      var cid = t.getAttribute('data-id');
      var cat = L.findCategory(state, cid);
      confirmModal({
        title: 'حذف فئة ' + (cat ? cat.name : '') + '؟',
        body: '<p>الفئة هتتشال من الإعدادات.</p>',
        yes: 'احذف', no: 'رجوع', danger: true
      }).then(function (yes) {
        if (!yes) return;
        snapshot();
        var res = L.removeCategory(state, cid);
        if (!res.ok) { undoStack.pop(); updateUndoButton(); toast(res.error); return; }
        save(); render(); toast('تم حذف الفئة', true);
      });
      return;
    }
    if (act === 'add-deduction') { deductionForm(t.getAttribute('data-id')); return; }
    if (act === 'remove-deduction') {
      var did = t.getAttribute('data-id');
      var ded = (state.deductions || []).filter(function (d) { return d.id === did; })[0];
      snapshot();
      L.removeDeduction(state, did);
      save();
      render();
      if (ded) workerMonthModal(ded.workerId); else closeModal();
      toast('تم حذف الخصم', true);
      return;
    }
    if (act === 'export-month') { exportMonth(viewMonth); return; }
    if (act === 'export-all') { exportAll(); return; }
    if (act === 'backup') { backup(); return; }
    if (act === 'restore') {
      var input = document.getElementById('restore-input');
      if (input) input.click();
      return;
    }
    if (act === 'wipe') { wipeAll(); return; }
    if (act === 'install') {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function () { deferredPrompt = null; });
      }
      return;
    }
  });

  document.addEventListener('change', function (ev) {
    var input = ev.target;
    var key = input.getAttribute && input.getAttribute('data-set');
    if (key) {
      var val;
      if (input.type === 'checkbox') val = input.checked;
      else if (input.type === 'number') val = Number(input.value);
      if (key === 'weekStart' || key === 'restDay') val = Number(input.value);
      else val = input.value;
      if (key === 'breakMinutes') {
        if (!isFinite(val) || val < 0 || val > 240) val = 30;
      }
      if (key === 'graceMinutes') {
        if (!isFinite(val) || val < 0 || val > 120) val = 0;
      }
      state.settings[key] = val;
      if (key === 'shiftStart' || key === 'shiftEnd') {
        var sh = L.shiftMinutes(state.settings);
        if (!sh) {
          state.settings[key] = key === 'shiftStart' ? '08:00' : '16:30';
          toast('وقت غير صحيح: نهاية الشيفت لازم تكون بعد بدايته');
        }
      }
      save();
      if (key === 'overtimeEnabled' || key === 'weekStart' || key === 'deductions' ||
          key === 'shiftStart' || key === 'shiftEnd' || key === 'breakMinutes' ||
          key === 'rounding' || key === 'chargeAbsence' || key === 'restDay') render();
      else toast('تم الحفظ');
      return;
    }
    if (input.id === 'restore-input' && input.files && input.files[0]) {
      restoreFromFile(input.files[0]);
      input.value = '';
    }
  });

  document.getElementById('undo-btn').addEventListener('click', function () {
    if (undo()) toast('تم التراجع');
  });

  document.getElementById('toast-undo').addEventListener('click', function () {
    if (undo()) toast('تم التراجع');
    document.getElementById('toast').setAttribute('hidden', '');
  });

  document.querySelectorAll('.tab').forEach(function (t) {
    t.addEventListener('click', function () {
      view = t.getAttribute('data-view');
      render();
      window.scrollTo(0, 0);
    });
  });

  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    deferredPrompt = ev;
    if (view === 'settings') render();
  });

  /* ---------- بدء التشغيل ---------- */
  function demoState() {
    var st = L.newState();
    var c1 = L.addCategory(st, 'فنيين', 300).category;
    var c2 = L.addCategory(st, 'مساعدين', 220).category;
    L.addWorker(st, 'أحمد محمود', 'ميكانيكي', c1.id);
    L.addWorker(st, 'محمود سيد', 'كهربائي', c1.id);
    L.addWorker(st, 'سامح فؤاد', 'مساعد', c2.id);
    L.addWorker(st, 'كريم عادل', 'حداد', c1.id);
    L.addDeduction(st, L.activeWorkers(st)[0].id, 50, 'غياب بدون إذن');
    var ids = L.activeWorkers(st).map(function (w) { return w.id; });
    var now = new Date();
    var t = function (d, h, mi) { return new Date(now.getFullYear(), now.getMonth(), d, h, mi).getTime(); };
    var day = now.getDate();
    for (var d = 1; d < day; d++) {
      for (var i = 0; i < ids.length; i++) {
        if ((d + i) % 7 === 0) continue;
        var late = (d + i) % 5 === 0 ? 20 : 0;
        L.checkIn(st, ids[i], t(d, 8, late));
        L.checkOut(st, ids[i], t(d, 16, (d + i) % 6 === 0 ? 0 : 30));
      }
    }
    L.checkIn(st, ids[0], t(day, 7, 40));
    L.checkOut(st, ids[0], t(day, 17, 15));
    L.checkIn(st, ids[1], t(day, 8, 10));
    L.checkOut(st, ids[1], t(day, 16, 30));
    L.checkIn(st, ids[2], t(day, 8, 0));
    L.checkOut(st, ids[2], t(day, 15, 30));
    return st;
  }

  (function boot() {
    var params = location.search || '';
    if (!state.workers.length && /[?&]demo=1/.test(params)) {
      state = demoState();
      save();
    }
    var vm = /[?&]view=(today|month|workers|settings)/.exec(params);
    if (vm) view = vm[1];
    var closed = L.closeStale(state, Date.now());
    if (closed.length) {
      save();
      var names = closed.map(function (e) {
        var w = L.findWorker(state, e.workerId);
        return (w ? w.name : '') + ' (' + L.fmtDateShort(e.dateKey) + ')';
      });
      setTimeout(function () { toast('قفلت خروج تلقائي: ' + names.join('، '), true); }, 400);
    }
    render();
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* مش مشكلة */ });
      });
    }
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () {});
    }
  })();

  /* للاختبار الآلي */
  window.__hodoor = {
    getState: function () { return state; },
    setState: function (s) { state = L.normalizeState(s); save(); render(); },
    checkIn: function (id, ts) { var r = L.checkIn(state, id, ts); save(); render(); return r; },
    checkOut: function (id, ts) { var r = L.checkOut(state, id, ts); save(); render(); return r; },
    exportMonthBytes: function (month) { return Array.from(buildMonthWorkbook([month])); },
    exportMonthBase64: function (month) {
      var bytes = buildMonthWorkbook([month]);
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    },
    render: render
  };
})();
