/* بناء ملف Excel للتقارير - مستخدم في التطبيق وفي الاختبارات */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HodoorExport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function headerCell(v) { return { v: v, s: 1 }; }
  function boldCell(v) { return { v: v, s: 2 }; }
  function numCell(v) { return { v: v, s: 3 }; }
  function centerCell(v) { return { v: v, s: 4 }; }

  function settingsLine(L, state) {
    var s = state.settings;
    return 'الشيفت: ' + s.shiftStart + ' - ' + s.shiftEnd + ' · استراحة: ' + (Number(s.breakMinutes) || 0) +
      ' دقيقة · اليوم الكامل: ' + L.fullDayHours(s) + ' ساعة · سماح التأخير: ' + (Number(s.graceMinutes) || 0) +
      ' دقيقة · الإضافي: ' + (s.overtimeEnabled ? 'محسوب (صباحي بحد أقصى ساعة + مسائي بدون حد)' : 'غير محسوب') +
      ' · العملة: ' + (s.currency || 'ج.م') + ' · التقريب: ' + (s.rounding === 'exact' ? 'بالقرش' : 'لأقرب جنيه') +
      ' · خصم الغياب: ' + (s.chargeAbsence ? 'مفعّل' : 'مقفول');
  }

  function wageSheet(L, state, month) {
    var w = L.wageSummary(state, month, Date.now());
    var cur = state.settings.currency || 'ج.م';
    var rows = [];
    rows.push([boldCell('أجور شهر ' + L.monthLabel(month) + ' (' + cur + ')')]);
    rows.push([boldCell(settingsLine(L, state))]);
    rows.push([]);
    rows.push([
      headerCell('الاسم'), headerCell('الفئة'), headerCell('اليومية'), headerCell('أيام الحضور'),
      headerCell('ساعات معتمدة'), headerCell('ساعات إضافي'), headerCell('أجر الإضافي'), headerCell('الأجر الأساسي'),
      headerCell('خصم مشي بدري'), headerCell('خصومات يدوية'), headerCell('خصم غياب'), headerCell('الصافي')
    ]);
    w.workers.forEach(function (x) {
      rows.push([
        x.name, x.categoryName, numCell(x.dailyRate), numCell(x.days),
        numCell(x.regularHours), numCell(x.otHours), numCell(x.otPay), numCell(x.basePay),
        numCell(x.earlyDeduction), numCell(x.manualDeductions), numCell(x.absenceCharge), numCell(x.net)
      ]);
    });
    rows.push([
      boldCell('الإجمالي'), '', '', boldCell(w.totals.days),
      numCell(w.totals.regularHours), numCell(w.totals.otHours), numCell(w.totals.otPay), numCell(w.totals.basePay),
      numCell(w.totals.earlyDeduction), numCell(w.totals.manualDeductions), numCell(w.totals.absenceCharge), numCell(w.totals.net)
    ]);
    return { name: 'أجور ' + month, widths: [22, 16, 11, 12, 14, 13, 13, 14, 15, 14, 12, 13], rows: rows };
  }

  function summarySheet(L, state, month, sum) {
    var rows = [];
    rows.push([boldCell('تقرير حضور شهر ' + L.monthLabel(month))]);
    rows.push([boldCell(settingsLine(L, state))]);
    rows.push([]);
    rows.push([
      headerCell('الاسم'), headerCell('الوظيفة'), headerCell('أيام الحضور'), headerCell('ساعات الدوام'),
      headerCell('إضافي صباحي'), headerCell('إضافي مسائي'), headerCell('إجمالي الإضافي'), headerCell('إجمالي الساعات'),
      headerCell('أيام خصم'), headerCell('ساعات خصم'), headerCell('أيام تأخير'), headerCell('دقائق التأخير')
    ]);
    sum.workers.forEach(function (w) {
      rows.push([
        w.name, w.job || '', numCell(w.days), numCell(w.regularHours),
        numCell(w.morningOt), numCell(w.eveningOt), numCell(w.overtime), numCell(w.hours),
        numCell(w.shortDays), numCell(w.deductionHours), numCell(w.lateDays), numCell(w.lateMinutes)
      ]);
    });
    rows.push([
      boldCell('الإجمالي'), '', boldCell(sum.totals.days), numCell(sum.totals.regularHours),
      numCell(sum.totals.morningOt), numCell(sum.totals.eveningOt), numCell(sum.totals.overtime), numCell(sum.totals.hours),
      numCell(sum.totals.shortDays), numCell(sum.totals.deductionHours), numCell(sum.totals.lateDays), ''
    ]);
    return { name: 'ملخص ' + month, widths: [24, 16, 12, 14, 13, 13, 14, 14, 11, 12, 11, 14], rows: rows };
  }

  function detailSheet(L, state, month, now) {
    var data = L.dayRows(state, month, now);
    var rows = [];
    rows.push([boldCell('سجل الحضور اليومي - ' + L.monthLabel(month))]);
    rows.push([boldCell(settingsLine(L, state))]);
    rows.push([]);
    rows.push([
      headerCell('التاريخ'), headerCell('اليوم'), headerCell('الاسم'), headerCell('الدخول'), headerCell('الخروج'),
      headerCell('ساعات الدوام'), headerCell('إضافي صباحي'), headerCell('إضافي مسائي'), headerCell('إجمالي الساعات'),
      headerCell('خصم'), headerCell('تأخير (دقائق)'), headerCell('ملاحظات')
    ]);
    data.rows.forEach(function (r) {
      var note = [];
      if (r.sessions > 1) note.push(r.sessions + ' فترات');
      if (r.autoClosed) note.push('خروج تلقائي (اتحسب نهاية الشيفت)');
      if (r.open) note.push('لسه مفتوح');
      if (r.note) note.push(r.note);
      rows.push([
        centerCell(r.dateKey), centerCell(r.weekday), r.workerName,
        centerCell(r.firstIn ? L.fmtTime24(r.firstIn) : ''),
        centerCell(r.lastOut ? L.fmtTime24(r.lastOut) : ''),
        numCell(r.regular), numCell(r.morningOt), numCell(r.eveningOt), numCell(r.hours),
        numCell(r.deduction), numCell(r.lateMinutes), note.join(' · ')
      ]);
    });
    if (!data.rows.length) rows.push(['مفيش حضور مسجل في الشهر ده']);
    return { name: month, widths: [12, 12, 22, 10, 10, 13, 13, 13, 14, 9, 13, 26], rows: rows };
  }

  function buildMonthWorkbook(L, X, state, months, now) {
    var t = now || Date.now();
    var sheets = [];
    var sums = months.map(function (m) { return L.monthSummary(state, m, t); });
    if (months.length === 1) {
      sheets.push(wageSheet(L, state, months[0]));
      sheets.push(summarySheet(L, state, months[0], sums[0]));
    } else {
      var allRows = [];
      allRows.push([boldCell('ملخص كل الشهور')]);
      allRows.push([boldCell(settingsLine(L, state))]);
      allRows.push([]);
      allRows.push([headerCell('الشهر'), headerCell('الاسم'), headerCell('أيام الحضور'), headerCell('ساعات الدوام'),
        headerCell('إضافي صباحي'), headerCell('إضافي مسائي'), headerCell('إجمالي الساعات'), headerCell('ساعات خصم'), headerCell('أيام تأخير')]);
      sums.forEach(function (sum) {
        sum.workers.forEach(function (w) {
          if (!w.days) return;
          allRows.push([L.monthLabel(sum.month), w.name, numCell(w.days), numCell(w.regularHours),
            numCell(w.morningOt), numCell(w.eveningOt), numCell(w.hours), numCell(w.deductionHours), numCell(w.lateDays)]);
        });
      });
      sheets.push({ name: 'ملخص كل الشهور', widths: [16, 24, 12, 14, 13, 13, 14, 12, 12], rows: allRows });
    }
    months.forEach(function (m) { sheets.push(detailSheet(L, state, m, t)); });
    return X.buildWorkbook(sheets);
  }

  return { buildMonthWorkbook: buildMonthWorkbook };
});
