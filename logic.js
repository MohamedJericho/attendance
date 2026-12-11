/* حضور وانصراف - منطق الحسابات والتخزين (يعمل في المتصفح وفي Node للاختبار) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Hodoor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* الشيفت: 08:00 - 16:30، استراحة 30 دقيقة = 8 ساعات معتمدة */
  var DEFAULT_SETTINGS = {
    shiftStart: '08:00',
    shiftEnd: '16:30',
    breakMinutes: 30,
    graceMinutes: 0,
    overtimeEnabled: true,
    deductions: true,
    weekStart: 6,
    currency: 'ج.م',
    rounding: 'nearest',
    chargeAbsence: false,
    restDay: 5
  };

  var AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  var AR_DAYS = ['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
  var AR_DAYS_SHORT = ['حد','إتنين','تلات','أربع','خميس','جمعة','سبت'];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function monthKeyOf(dk) { return String(dk).slice(0, 7); }
  function parseDateKey(dk) { var p = String(dk).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function monthLabel(monthKey) {
    var p = monthKey.split('-').map(Number);
    return AR_MONTHS[p[1] - 1] + ' ' + p[0];
  }
  function shiftMonth(monthKey, delta) {
    var p = monthKey.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1 + delta, 1);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }
  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function startOfDayMs(dk) {
    var d = parseDateKey(dk);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
  }
  function endOfDayMs(dk) {
    var d = parseDateKey(dk);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 0, 0).getTime();
  }
  function minutesOfDay(ts) {
    var d = new Date(ts);
    return d.getHours() * 60 + d.getMinutes();
  }
  function round1(n) { return Math.round(n * 10) / 10; }
  function round2(n) { return Math.round(n * 100) / 100; }

  function timeToMinutes(v) {
    var str = String(v || '').trim();
    if (!/^\d{1,2}:\d{2}$/.test(str)) return null;
    var p = str.split(':').map(Number);
    if (p[0] > 23 || p[1] > 59) return null;
    return p[0] * 60 + p[1];
  }

  function shiftMinutes(settings) {
    var start = timeToMinutes(settings.shiftStart);
    var end = timeToMinutes(settings.shiftEnd);
    if (start === null || end === null || end <= start) return null;
    return { start: start, end: end };
  }

  /* اليوم الكامل المعتمد = مدة الشيفت ناقص الاستراحة */
  function fullDayHours(settings) {
    var sh = shiftMinutes(settings);
    if (!sh) return 8;
    var brk = Number(settings.breakMinutes) || 0;
    var h = (sh.end - sh.start - brk) / 60;
    return h > 0 ? round2(h) : 0;
  }

  /* الساعات المعتمدة بتتقرب لنص ساعة لتحت (16:00 = 7.5) */
  function halfHourFloor(h) {
    if (!isFinite(h) || h <= 0) return 0;
    return Math.floor(h * 2) / 2;
  }

  function newState() {
    return {
      version: 1,
      createdAt: Date.now(),
      settings: Object.assign({}, DEFAULT_SETTINGS),
      workers: [],
      entries: {},
      categories: [],
      deductions: []
    };
  }

  function normalizeState(raw) {
    var s = (raw && typeof raw === 'object') ? raw : {};
    var workers = Array.isArray(s.workers) ? s.workers.filter(function (w) {
      return w && w.id && w.name;
    }).map(function (w) {
      var periods = Array.isArray(w.categoryPeriods) ? w.categoryPeriods.filter(function (p) {
        return p && p.categoryId && p.from;
      }).map(function (p) {
        return { categoryId: String(p.categoryId), from: String(p.from).slice(0, 10) };
      }).sort(function (a, b) { return a.from < b.from ? -1 : 1; }) : [];
      if (!periods.length && w.categoryId) periods.push({ categoryId: String(w.categoryId), from: '1970-01-01' });
      return {
        id: String(w.id),
        name: String(w.name).slice(0, 80),
        job: w.job ? String(w.job).slice(0, 60) : '',
        categoryId: w.categoryId ? String(w.categoryId) : (periods.length ? periods[periods.length - 1].categoryId : ''),
        categoryPeriods: periods,
        archived: !!w.archived,
        createdAt: w.createdAt || Date.now()
      };
    }) : [];
    var ids = {};
    workers.forEach(function (w) { ids[w.id] = true; });
    var entries = {};
    var src = (s.entries && typeof s.entries === 'object') ? s.entries : {};
    Object.keys(src).forEach(function (k) {
      var e = src[k];
      if (!e || !e.workerId || !e.dateKey || !ids[e.workerId]) return;
      var inTs = Number(e.inTs);
      if (!inTs) return;
      entries[e.id || k] = {
        id: e.id || k,
        workerId: String(e.workerId),
        dateKey: String(e.dateKey),
        inTs: inTs,
        outTs: e.outTs ? Number(e.outTs) : null,
        autoClosed: !!e.autoClosed,
        note: e.note ? String(e.note).slice(0, 200) : ''
      };
    });
    var settings = Object.assign({}, DEFAULT_SETTINGS, s.settings || {});
    if (s.settings && !s.settings.shiftStart && s.settings.workStart) settings.shiftStart = s.settings.workStart;
    if (s.settings && s.settings.graceMinutes === undefined && s.settings.lateGraceMinutes !== undefined) {
      settings.graceMinutes = s.settings.lateGraceMinutes;
    }
    var categories = Array.isArray(s.categories) ? s.categories.filter(function (c) {
      return c && c.id && c.name;
    }).map(function (c) {
      return {
        id: String(c.id),
        name: String(c.name).slice(0, 40),
        dailyRate: isFinite(Number(c.dailyRate)) ? Math.max(0, round2(Number(c.dailyRate))) : 0
      };
    }) : [];
    var deductions = Array.isArray(s.deductions) ? s.deductions.filter(function (d) {
      return d && d.workerId && d.dateKey && isFinite(Number(d.amount));
    }).map(function (d) {
      return {
        id: d.id || uid('d'),
        workerId: String(d.workerId),
        amount: round2(Number(d.amount)),
        reason: d.reason ? String(d.reason).slice(0, 120) : '',
        dateKey: String(d.dateKey).slice(0, 10),
        createdAt: d.createdAt || Date.now()
      };
    }) : [];
    return {
      version: 1,
      createdAt: s.createdAt || Date.now(),
      settings: settings,
      workers: workers,
      entries: entries,
      categories: categories,
      deductions: deductions
    };
  }

  function cmpName(a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); }

  function activeWorkers(state) {
    return state.workers.filter(function (w) { return !w.archived; }).slice().sort(cmpName);
  }

  function findWorker(state, id) {
    for (var i = 0; i < state.workers.length; i++) if (state.workers[i].id === id) return state.workers[i];
    return null;
  }

  function addWorker(state, name, job, categoryId) {
    var clean = String(name || '').trim();
    if (!clean) return { ok: false, error: 'اكتب اسم العامل' };
    var dup = state.workers.some(function (w) { return !w.archived && w.name.trim() === clean; });
    if (dup) return { ok: false, error: 'فيه عامل بنفس الاسم' };
    var cat = categoryId ? String(categoryId) : '';
    var w = {
      id: uid('w'),
      name: clean.slice(0, 80),
      job: String(job || '').trim().slice(0, 60),
      categoryId: cat,
      categoryPeriods: cat ? [{ categoryId: cat, from: '1970-01-01' }] : [],
      archived: false,
      createdAt: Date.now()
    };
    state.workers.push(w);
    return { ok: true, worker: w };
  }

  function updateWorker(state, id, name, job, categoryId, categoryFrom) {
    var w = findWorker(state, id);
    if (!w) return { ok: false, error: 'العامل مش موجود' };
    var clean = String(name || '').trim();
    if (!clean) return { ok: false, error: 'اكتب اسم العامل' };
    var dup = state.workers.some(function (o) { return o.id !== id && !o.archived && o.name.trim() === clean; });
    if (dup) return { ok: false, error: 'فيه عامل بنفس الاسم' };
    w.name = clean.slice(0, 80);
    w.job = String(job || '').trim().slice(0, 60);
    if (categoryId !== undefined && categoryId !== null) {
      var cat = String(categoryId);
      if (cat !== w.categoryId) setWorkerCategory(state, id, cat, categoryFrom || dateKey(new Date()));
    }
    return { ok: true, worker: w };
  }

  function archiveWorker(state, id) {
    var w = findWorker(state, id);
    if (!w) return { ok: false, error: 'العامل مش موجود' };
    w.archived = true;
    return { ok: true, worker: w };
  }

  function restoreWorker(state, id) {
    var w = findWorker(state, id);
    if (!w) return { ok: false, error: 'العامل مش موجود' };
    w.archived = false;
    return { ok: true, worker: w };
  }

  function openEntry(state, workerId) {
    var best = null;
    Object.keys(state.entries).forEach(function (k) {
      var e = state.entries[k];
      if (e.workerId === workerId && e.outTs === null) {
        if (!best || e.inTs > best.inTs) best = e;
      }
    });
    return best;
  }

  function checkIn(state, workerId, nowTs) {
    var now = nowTs || Date.now();
    var w = findWorker(state, workerId);
    if (!w) return { ok: false, error: 'العامل مش موجود' };
    if (w.archived) return { ok: false, error: 'العامل متشال من القائمة' };
    var open = openEntry(state, workerId);
    if (open) {
      if (open.dateKey === dateKey(new Date(now))) return { ok: false, error: 'مسجل دخول بالفعل', entry: open };
      open.outTs = endOfDayMs(open.dateKey);
      open.autoClosed = true;
    }
    var e = { id: uid('e'), workerId: workerId, dateKey: dateKey(new Date(now)), inTs: now, outTs: null, autoClosed: false, note: '' };
    state.entries[e.id] = e;
    return { ok: true, entry: e, closedPrevious: open || null };
  }

  function checkOut(state, workerId, nowTs) {
    var now = nowTs || Date.now();
    var open = openEntry(state, workerId);
    if (!open) return { ok: false, error: 'مفيش دخول مفتوح' };
    var todayKey = dateKey(new Date(now));
    if (open.dateKey === todayKey) {
      open.outTs = now;
      open.autoClosed = false;
    } else {
      open.outTs = endOfDayMs(open.dateKey);
      open.autoClosed = true;
    }
    return { ok: true, entry: open, previousDay: open.dateKey !== todayKey };
  }

  function closeStale(state, nowTs) {
    var now = nowTs || Date.now();
    var todayKey = dateKey(new Date(now));
    var closed = [];
    Object.keys(state.entries).forEach(function (k) {
      var e = state.entries[k];
      if (e.outTs === null && e.dateKey < todayKey) {
        e.outTs = endOfDayMs(e.dateKey);
        e.autoClosed = true;
        closed.push(e);
      }
    });
    return closed;
  }

  function entryHours(entry, nowTs) {
    if (!entry) return 0;
    var end = entry.outTs === null ? (nowTs || Date.now()) : entry.outTs;
    var ms = end - entry.inTs;
    return ms > 0 ? ms / 3600000 : 0;
  }

  function hoursFmt(h) {
    var v = round2(h);
    if (Math.abs(v - Math.round(v)) < 0.005) return String(Math.round(v));
    return v.toFixed(1).replace(/\.0$/, '');
  }

  function fmtTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var h = d.getHours();
    var m = d.getMinutes();
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + pad2(m) + ' ' + suffix;
  }

  function fmtTime24(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function fmtDateLong(dk) {
    var d = parseDateKey(dk);
    return AR_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function fmtDateShort(dk) {
    var d = parseDateKey(dk);
    return d.getDate() + ' ' + AR_MONTHS[d.getMonth()];
  }

  function weekdayName(dk) { return AR_DAYS[parseDateKey(dk).getDay()]; }

  /* ---------- حساب صف اليوم ---------- */
  function buildRow(state, worker, dk, sessions, now) {
    sessions.sort(function (a, b) { return a.inTs - b.inTs; });
    var st = state.settings;
    var sh = shiftMinutes(st) || { start: 480, end: 990 };
    var full = fullDayHours(st);
    var breakMin = Number(st.breakMinutes) || 0;
    var dayStart = startOfDayMs(dk);
    var shiftStartMs = dayStart + sh.start * 60000;
    var shiftEndMs = dayStart + sh.end * 60000;

    var open = false;
    var anyAuto = false;
    var firstIn = sessions[0].inTs;
    var lastOut = null;
    for (var i = sessions.length - 1; i >= 0; i--) { if (sessions[i].outTs !== null) { lastOut = sessions[i].outTs; break; } }

    var onSiteMin = 0;
    var overlapMin = 0;
    sessions.forEach(function (e) {
      var end = e.outTs === null ? now : e.outTs;
      if (e.autoClosed && e.outTs !== null) {
        anyAuto = true;
        end = Math.min(end, shiftEndMs); /* خروج تلقائي: بنحسب لحد نهاية الشيفت */
      }
      if (end <= e.inTs) return;
      onSiteMin += (end - e.inTs) / 60000;
      var a = Math.max(e.inTs, shiftStartMs);
      var b = Math.min(end, shiftEndMs);
      if (b > a) overlapMin += (b - a) / 60000;
      if (e.outTs === null) open = true;
    });

    var breakTaken = breakMin > 0 && overlapMin >= 240;
    var regularMin = Math.max(0, overlapMin - (breakTaken ? breakMin : 0));
    var regular = Math.min(full, halfHourFloor(regularMin / 60));

    var lastEnd = lastOut === null ? now : (anyAuto ? Math.min(lastOut, shiftEndMs) : lastOut);
    var morningOt = Math.max(0, (sh.start - minutesOfDay(firstIn)) / 60);
    if (firstIn < dayStart) morningOt = 1;
    morningOt = round2(Math.min(1, morningOt));
    var eveningOt = round2(Math.max(0, (lastEnd - shiftEndMs) / 3600000));

    var overtime = st.overtimeEnabled ? round2(morningOt + eveningOt) : 0;
    var deduction = open ? 0 : round2(Math.max(0, full - regular));
    var earlyLeave = !open && lastOut !== null && lastEnd < shiftEndMs && deduction > 0;

    var lateMinutes = Math.max(0, minutesOfDay(firstIn) - sh.start - (Number(st.graceMinutes) || 0));
    if (firstIn < shiftStartMs) lateMinutes = 0;

    return {
      workerId: worker.id,
      workerName: worker.name,
      job: worker.job || '',
      dateKey: dk,
      weekday: weekdayName(dk),
      firstIn: firstIn,
      lastOut: lastOut,
      sessions: sessions.length,
      onSite: round2(onSiteMin / 60),
      breakHours: breakTaken ? round2(breakMin / 60) : 0,
      regular: round2(regular),
      morningOt: morningOt,
      eveningOt: eveningOt,
      overtime: overtime,
      hours: round2(regular + overtime),
      deduction: deduction,
      earlyLeave: earlyLeave,
      fullDay: full,
      lateMinutes: lateMinutes,
      open: open,
      autoClosed: anyAuto,
      note: sessions.map(function (e) { return e.note; }).filter(Boolean).join(' / ')
    };
  }

  function dayRows(state, month, nowTs) {
    var now = nowTs || Date.now();
    var groups = {};
    Object.keys(state.entries).forEach(function (k) {
      var e = state.entries[k];
      if (month && monthKeyOf(e.dateKey) !== month) return;
      var key = e.workerId + '|' + e.dateKey;
      (groups[key] = groups[key] || []).push(e);
    });
    var rows = [];
    var byWorker = {};
    Object.keys(groups).forEach(function (key) {
      var sessions = groups[key];
      var w = findWorker(state, sessions[0].workerId);
      if (!w) return;
      var row = buildRow(state, w, sessions[0].dateKey, sessions, now);
      rows.push(row);
      (byWorker[w.id] = byWorker[w.id] || []).push(row);
    });
    rows.sort(function (a, b) {
      if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
      return cmpName({ name: a.workerName }, { name: b.workerName });
    });
    return { rows: rows, byWorker: byWorker };
  }

  function monthSummary(state, month, nowTs) {
    var now = nowTs || Date.now();
    var data = dayRows(state, month, now);
    var list = [];
    state.workers.forEach(function (w) {
      var rows = data.byWorker[w.id] || [];
      if (!rows.length && w.archived) return;
      var totalHours = 0, regularHours = 0, overtime = 0, morningOt = 0, eveningOt = 0;
      var lateDays = 0, lateMinutes = 0, openDays = 0, deductionHours = 0, shortDays = 0;
      rows.forEach(function (r) {
        totalHours += r.hours;
        regularHours += r.regular;
        overtime += r.overtime;
        morningOt += r.morningOt;
        eveningOt += r.eveningOt;
        if (r.lateMinutes > 0) { lateDays++; lateMinutes += r.lateMinutes; }
        if (r.deduction > 0) { shortDays++; deductionHours += r.deduction; }
        if (r.open) openDays++;
      });
      list.push({
        workerId: w.id,
        name: w.name,
        job: w.job || '',
        archived: !!w.archived,
        days: rows.length,
        hours: round2(totalHours),
        regularHours: round2(regularHours),
        overtime: round2(overtime),
        morningOt: round2(morningOt),
        eveningOt: round2(eveningOt),
        lateDays: lateDays,
        lateMinutes: lateMinutes,
        openDays: openDays,
        deductionHours: round2(deductionHours),
        shortDays: shortDays,
        rows: rows
      });
    });
    list.sort(function (a, b) {
      if (a.archived !== b.archived) return a.archived ? 1 : -1;
      return cmpName(a, b);
    });
    var totals = {
      days: 0, hours: 0, regularHours: 0, overtime: 0, morningOt: 0, eveningOt: 0,
      lateDays: 0, deductionHours: 0, shortDays: 0,
      workers: list.filter(function (x) { return x.days > 0; }).length
    };
    list.forEach(function (x) {
      totals.days += x.days; totals.hours += x.hours; totals.regularHours += x.regularHours;
      totals.overtime += x.overtime; totals.morningOt += x.morningOt; totals.eveningOt += x.eveningOt;
      totals.lateDays += x.lateDays; totals.deductionHours += x.deductionHours; totals.shortDays += x.shortDays;
    });
    ['hours', 'regularHours', 'overtime', 'morningOt', 'eveningOt', 'deductionHours'].forEach(function (k) {
      totals[k] = round2(totals[k]);
    });
    return { month: month, workers: list, totals: totals };
  }

  function todayStats(state, nowTs) {
    var now = nowTs || Date.now();
    var todayKey = dateKey(new Date(now));
    var workers = activeWorkers(state);
    var rows = dayRows(state, monthKeyOf(todayKey), now).rows.filter(function (r) { return r.dateKey === todayKey; });
    var byId = {};
    rows.forEach(function (r) { byId[r.workerId] = r; });
    var inside = 0, outside = 0, absent = 0, hours = 0, overtime = 0;
    workers.forEach(function (w) {
      var r = byId[w.id];
      if (!r) { absent++; return; }
      hours += r.hours;
      overtime += r.overtime;
      if (r.open) inside++; else outside++;
    });
    return {
      dateKey: todayKey,
      workers: workers,
      rows: byId,
      inside: inside,
      outside: outside,
      absent: absent,
      hours: round2(hours),
      overtime: round2(overtime)
    };
  }

  function weekStartKey(dk, weekStart) {
    var d = parseDateKey(dk);
    var ws = Number(weekStart);
    if (isNaN(ws) || ws < 0 || ws > 6) ws = 6;
    var diff = (d.getDay() - ws + 7) % 7;
    var start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff);
    return dateKey(start);
  }

  function weekEndKey(startKey) {
    var d = parseDateKey(startKey);
    return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6));
  }

  function rangeHours(state, fromKey, toKey, nowTs) {
    var now = nowTs || Date.now();
    var months = {};
    months[monthKeyOf(fromKey)] = true;
    months[monthKeyOf(toKey)] = true;
    var total = 0;
    Object.keys(months).forEach(function (m) {
      dayRows(state, m, now).rows.forEach(function (r) {
        if (r.dateKey >= fromKey && r.dateKey <= toKey) total += r.hours;
      });
    });
    return round2(total);
  }

  function weeksOfMonth(state, month) {
    var p = month.split('-').map(Number);
    var last = new Date(p[0], p[1], 0).getDate();
    var startKey = weekStartKey(month + '-01', state.settings.weekStart);
    var out = [];
    var cursor = startKey;
    var guard = 0;
    while (cursor <= month + '-' + pad2(last) && guard < 8) {
      var end = weekEndKey(cursor);
      out.push({ start: cursor, end: end });
      var d = parseDateKey(end);
      cursor = dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
      guard++;
    }
    return out;
  }

  function availableMonths(state) {
    var set = {};
    Object.keys(state.entries).forEach(function (k) { set[monthKeyOf(state.entries[k].dateKey)] = true; });
    var list = Object.keys(set).sort();
    var cur = dateKey(new Date()).slice(0, 7);
    if (list.indexOf(cur) === -1) list.push(cur);
    return list.sort();
  }

  function serialize(state) {
    return JSON.stringify({ app: 'hodoor', version: 1, exportedAt: new Date().toISOString(), state: state }, null, 2);
  }

  function parseBackup(text) {
    var parsed;
    try { parsed = JSON.parse(text); } catch (err) { return { ok: false, error: 'الملف مش مقروء (مش JSON)' }; }
    var raw = parsed && parsed.state ? parsed.state : parsed;
    if (!raw || typeof raw !== 'object') return { ok: false, error: 'الملف مش فيه بيانات' };
    if (!Array.isArray(raw.workers)) return { ok: false, error: 'الملف مش نسخة احتياطية من التطبيق' };
    var st = normalizeState(raw);
    return { ok: true, state: st, workers: st.workers.length, entries: Object.keys(st.entries).length };
  }

  function mergeStates(base, incoming) {
    var merged = normalizeState(base);
    var ids = {};
    merged.workers.forEach(function (w) { ids[w.id] = true; });
    incoming.workers.forEach(function (w) {
      if (!ids[w.id]) { merged.workers.push(w); ids[w.id] = true; }
    });
    Object.keys(incoming.entries).forEach(function (k) {
      if (!merged.entries[k]) merged.entries[k] = incoming.entries[k];
    });
    return merged;
  }

  /* ---------- الفئات واليوميات ---------- */
  function findCategory(state, id) {
    var list = state.categories || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function addCategory(state, name, dailyRate) {
    var clean = String(name || '').trim();
    if (!clean) return { ok: false, error: 'اكتب اسم الفئة' };
    var rate = Number(dailyRate);
    if (!isFinite(rate) || rate < 0) return { ok: false, error: 'اليومية لازم تكون رقم' };
    state.categories = state.categories || [];
    var c = { id: uid('c'), name: clean.slice(0, 40), dailyRate: round2(rate) };
    state.categories.push(c);
    return { ok: true, category: c };
  }

  function updateCategory(state, id, name, dailyRate) {
    var c = findCategory(state, id);
    if (!c) return { ok: false, error: 'الفئة مش موجودة' };
    var clean = String(name || '').trim();
    if (!clean) return { ok: false, error: 'اكتب اسم الفئة' };
    var rate = Number(dailyRate);
    if (!isFinite(rate) || rate < 0) return { ok: false, error: 'اليومية لازم تكون رقم' };
    c.name = clean.slice(0, 40);
    c.dailyRate = round2(rate);
    return { ok: true, category: c };
  }

  function removeCategory(state, id) {
    var used = (state.workers || []).some(function (w) {
      if (w.categoryId === id) return true;
      return (w.categoryPeriods || []).some(function (p) { return p.categoryId === id; });
    });
    if (used) return { ok: false, error: 'الفئة دي مربوطة بعمال، غيّر فئتهم الأول' };
    state.categories = (state.categories || []).filter(function (c) { return c.id !== id; });
    return { ok: true };
  }

  function setWorkerCategory(state, workerId, categoryId, fromKey) {
    var w = findWorker(state, workerId);
    if (!w) return { ok: false, error: 'العامل مش موجود' };
    var from = fromKey || dateKey(new Date());
    w.categoryId = String(categoryId || '');
    w.categoryPeriods = (w.categoryPeriods || []).filter(function (p) { return p.from < from; });
    if (categoryId) w.categoryPeriods.push({ categoryId: String(categoryId), from: from });
    w.categoryPeriods.sort(function (a, b) { return a.from < b.from ? -1 : 1; });
    return { ok: true, worker: w };
  }

  function categoryForDay(state, worker, dk) {
    if (!worker) return null;
    var periods = worker.categoryPeriods || [];
    var chosen = null;
    for (var i = 0; i < periods.length; i++) {
      if (periods[i].from <= dk) chosen = periods[i];
    }
    var id = chosen ? chosen.categoryId : worker.categoryId;
    return id ? findCategory(state, id) : null;
  }

  function rateForDay(state, worker, dk) {
    var c = categoryForDay(state, worker, dk);
    return c ? (Number(c.dailyRate) || 0) : 0;
  }

  /* ---------- الخصومات ---------- */
  function addDeduction(state, workerId, amount, reason, dk) {
    var w = findWorker(state, workerId);
    if (!w) return { ok: false, error: 'العامل مش موجود' };
    var amt = Number(amount);
    if (!isFinite(amt) || amt <= 0) return { ok: false, error: 'اكتب مبلغ صحيح' };
    var d = {
      id: uid('d'),
      workerId: workerId,
      amount: round2(amt),
      reason: String(reason || '').trim().slice(0, 120),
      dateKey: String(dk || dateKey(new Date())).slice(0, 10),
      createdAt: Date.now()
    };
    state.deductions = state.deductions || [];
    state.deductions.push(d);
    return { ok: true, deduction: d };
  }

  function removeDeduction(state, id) {
    state.deductions = (state.deductions || []).filter(function (d) { return d.id !== id; });
    return { ok: true };
  }

  function deductionsForMonth(state, workerId, month) {
    return (state.deductions || []).filter(function (d) {
      return d.workerId === workerId && monthKeyOf(d.dateKey) === month;
    }).sort(function (a, b) { return a.dateKey < b.dateKey ? -1 : 1; });
  }

  /* ---------- الأجور ---------- */
  function money(state, v) {
    var n = Number(v) || 0;
    return (state.settings.rounding === 'exact') ? round2(n) : Math.round(n);
  }

  function moneyFmt(state, v) {
    var n = money(state, v);
    var cur = state.settings.currency || 'ج.م';
    return (state.settings.rounding === 'exact' ? n.toFixed(2) : String(n)) + ' ' + cur;
  }

  function absentDaysInMonth(state, worker, month, rows, nowTs) {
    var now = nowTs || Date.now();
    var p = month.split('-').map(Number);
    var lastDay = new Date(p[0], p[1], 0).getDate();
    var start = month + '-01';
    var created = dateKey(new Date(worker.createdAt || 0));
    if (created > start) start = created;
    var end = month + '-' + pad2(lastDay);
    var todayKey = dateKey(new Date(now));
    if (todayKey < end) end = todayKey;
    var have = {};
    rows.forEach(function (r) { have[r.dateKey] = true; });
    var d = parseDateKey(start);
    var out = 0;
    var guard = 0;
    while (dateKey(d) <= end && guard < 40) {
      var dk = dateKey(d);
      if (d.getDay() !== Number(state.settings.restDay) && !have[dk]) out++;
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      guard++;
    }
    return out;
  }

  function wageSummary(state, month, nowTs) {
    var now = nowTs || Date.now();
    var data = monthSummary(state, month, now);
    var cur = state.settings.currency || 'ج.م';
    var list = [];
    data.workers.forEach(function (w) {
      var worker = findWorker(state, w.workerId);
      if (!worker) return;
      var base = 0, otPay = 0, earlyDed = 0, otHours = 0, regHours = 0, rate = 0;
      w.rows.forEach(function (r) {
        var dayRate = rateForDay(state, worker, r.dateKey);
        var hourly = dayRate / 8;
        base += dayRate;
        earlyDed += r.deduction * hourly;
        otHours += r.overtime;
        otPay += r.overtime * hourly;
        regHours += r.regular;
        rate = dayRate;
      });
      var cat = categoryForDay(state, worker, dateKey(new Date(now))) || findCategory(state, worker.categoryId);
      var manualList = deductionsForMonth(state, w.workerId, month);
      var manual = 0;
      manualList.forEach(function (d) { manual += d.amount; });
      var absentDays = state.settings.chargeAbsence ? absentDaysInMonth(state, worker, month, w.rows, now) : 0;
      var basePay = money(state, base);
      var otPayR = money(state, otPay);
      var earlyR = money(state, earlyDed);
      var manualR = money(state, manual);
      var absenceR = money(state, absentDays * rate);
      var net = money(state, basePay + otPayR - earlyR - manualR - absenceR);
      list.push({
        workerId: w.workerId,
        name: w.name,
        archived: !!w.archived,
        categoryName: cat ? cat.name : 'بدون فئة',
        dailyRate: rate,
        days: w.days,
        regularHours: round2(regHours),
        otHours: round2(otHours),
        morningOt: w.morningOt,
        eveningOt: w.eveningOt,
        basePay: basePay,
        otPay: otPayR,
        earlyDeduction: earlyR,
        manualDeductions: manualR,
        manualList: manualList,
        absentDays: absentDays,
        absenceCharge: absenceR,
        net: net,
        currency: cur
      });
    });
    var totals = { days: 0, regularHours: 0, otHours: 0, basePay: 0, otPay: 0, earlyDeduction: 0, manualDeductions: 0, absenceCharge: 0, net: 0 };
    list.forEach(function (x) {
      totals.days += x.days;
      totals.regularHours += x.regularHours;
      totals.otHours += x.otHours;
      totals.basePay += x.basePay;
      totals.otPay += x.otPay;
      totals.earlyDeduction += x.earlyDeduction;
      totals.manualDeductions += x.manualDeductions;
      totals.absenceCharge += x.absenceCharge;
      totals.net += x.net;
    });
    ['regularHours', 'otHours', 'basePay', 'otPay', 'earlyDeduction', 'manualDeductions', 'absenceCharge', 'net'].forEach(function (k) {
      totals[k] = round2(totals[k]);
    });
    return { month: month, workers: list, totals: totals, currency: cur };
  }

  return {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    AR_MONTHS: AR_MONTHS,
    AR_DAYS: AR_DAYS,
    AR_DAYS_SHORT: AR_DAYS_SHORT,
    pad2: pad2,
    dateKey: dateKey,
    monthKeyOf: monthKeyOf,
    parseDateKey: parseDateKey,
    monthLabel: monthLabel,
    shiftMonth: shiftMonth,
    uid: uid,
    newState: newState,
    normalizeState: normalizeState,
    activeWorkers: activeWorkers,
    findWorker: findWorker,
    addWorker: addWorker,
    updateWorker: updateWorker,
    findCategory: findCategory,
    addCategory: addCategory,
    updateCategory: updateCategory,
    removeCategory: removeCategory,
    setWorkerCategory: setWorkerCategory,
    categoryForDay: categoryForDay,
    rateForDay: rateForDay,
    addDeduction: addDeduction,
    removeDeduction: removeDeduction,
    deductionsForMonth: deductionsForMonth,
    money: money,
    moneyFmt: moneyFmt,
    absentDaysInMonth: absentDaysInMonth,
    wageSummary: wageSummary,
    archiveWorker: archiveWorker,
    restoreWorker: restoreWorker,
    openEntry: openEntry,
    checkIn: checkIn,
    checkOut: checkOut,
    closeStale: closeStale,
    entryHours: entryHours,
    round1: round1,
    round2: round2,
    hoursFmt: hoursFmt,
    fmtTime: fmtTime,
    fmtTime24: fmtTime24,
    fmtDateLong: fmtDateLong,
    fmtDateShort: fmtDateShort,
    weekdayName: weekdayName,
    timeToMinutes: timeToMinutes,
    shiftMinutes: shiftMinutes,
    fullDayHours: fullDayHours,
    halfHourFloor: halfHourFloor,
    dayRows: dayRows,
    monthSummary: monthSummary,
    todayStats: todayStats,
    weekStartKey: weekStartKey,
    weekEndKey: weekEndKey,
    rangeHours: rangeHours,
    weeksOfMonth: weeksOfMonth,
    availableMonths: availableMonths,
    serialize: serialize,
    parseBackup: parseBackup,
    mergeStates: mergeStates
  };
});
