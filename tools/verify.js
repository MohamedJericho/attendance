/* اختبار منطق الحسابات وملف Excel - يشتغل بـ node */
const fs = require('fs');
const L = require('../logic.js');
const X = require('../xlsx.js');
const E = require('../export.js');

function ts(y, m, d, h, min) { return new Date(y, m - 1, d, h, min, 0, 0).getTime(); }

let failures = 0;
function check(label, actual, expected, tol) {
  const ok = typeof expected === 'number'
    ? Math.abs(actual - expected) <= (tol === undefined ? 0.005 : tol)
    : actual === expected;
  if (!ok) { failures++; console.log('FAIL', label, 'got', actual, 'expected', expected); }
  else console.log('ok  ', label, '=', actual);
}

const st = L.newState();
L.addWorker(st, 'أحمد محمود', 'ميكانيكي');
L.addWorker(st, 'محمود سيد', 'كهربائي');
L.addWorker(st, 'سامح فؤاد', 'مساعد');
const idOf = n => L.activeWorkers(st).find(w => w.name === n).id;
const a = idOf('أحمد محمود'), m = idOf('محمود سيد'), s = idOf('سامح فؤاد');

L.checkIn(st, a, ts(2026, 12, 8, 8, 0));   L.checkOut(st, a, ts(2026, 12, 8, 16, 30));
L.checkIn(st, m, ts(2026, 12, 8, 8, 20));  L.checkOut(st, m, ts(2026, 12, 8, 16, 0));
L.checkIn(st, a, ts(2026, 12, 9, 7, 20));  L.checkOut(st, a, ts(2026, 12, 9, 18, 0));
L.checkIn(st, m, ts(2026, 12, 9, 6, 0));   L.checkOut(st, m, ts(2026, 12, 9, 17, 15));
L.checkIn(st, a, ts(2026, 12, 10, 8, 0));
L.checkIn(st, s, ts(2026, 12, 10, 8, 5));

const now = ts(2026, 12, 10, 12, 0);
const sum = L.monthSummary(st, '2026-12', now);
const by = {};
sum.workers.forEach(w => { by[w.name] = w; });

check('days ahmed', by['أحمد محمود'].days, 3);
check('regular ahmed', by['أحمد محمود'].regularHours, 19.5, 0.01);
check('morning ot ahmed', by['أحمد محمود'].morningOt, 0.67, 0.01);
check('evening ot ahmed', by['أحمد محمود'].eveningOt, 1.5, 0.01);
check('hours ahmed', by['أحمد محمود'].hours, 21.67, 0.01);

check('days mahmoud', by['محمود سيد'].days, 2);
check('regular mahmoud', by['محمود سيد'].regularHours, 15, 0.01);
check('morning ot mahmoud capped', by['محمود سيد'].morningOt, 1, 0.01);
check('evening ot mahmoud', by['محمود سيد'].eveningOt, 0.75, 0.01);
check('hours mahmoud', by['محمود سيد'].hours, 16.75, 0.01);
check('deduction mahmoud', by['محمود سيد'].deductionHours, 1, 0.01);
check('short days mahmoud', by['محمود سيد'].shortDays, 1);
check('late minutes mahmoud', by['محمود سيد'].lateMinutes, 20);
check('late days mahmoud', by['محمود سيد'].lateDays, 1);

check('sameh open days', by['سامح فؤاد'].openDays, 1);
check('sameh regular till noon', by['سامح فؤاد'].regularHours, 3.5, 0.01);

check('month days', sum.totals.days, 6);
check('month hours', sum.totals.hours, 41.92, 0.02);
check('month overtime', sum.totals.overtime, 3.92, 0.02);

const rows = L.dayRows(st, '2026-12', now).rows;
const r1 = rows.find(r => r.workerId === m && r.dateKey === '2026-12-08');
check('mahmoud 8th regular', r1.regular, 7);
check('mahmoud 8th deduction', r1.deduction, 1);
check('mahmoud 8th early leave', r1.earlyLeave, true);

const st2 = L.normalizeState(JSON.parse(JSON.stringify(st)));
const openE = L.openEntry(st2, s);
openE.outTs = ts(2026, 12, 10, 23, 59);
openE.autoClosed = true;
const autoRow = L.dayRows(st2, '2026-12', ts(2026, 12, 11, 9, 0)).rows.find(r => r.workerId === s);
check('auto close regular (دخل 8:05)', autoRow.regular, 7.5);
const openA = L.openEntry(st2, a);
openA.outTs = ts(2026, 12, 10, 23, 59);
openA.autoClosed = true;
const autoA = L.dayRows(st2, '2026-12', ts(2026, 12, 11, 9, 0)).rows.find(r => r.workerId === a && r.dateKey === '2026-12-10');
check('auto close regular (دخل 8:00)', autoA.regular, 8);
check('auto close no ot (دخل 8:00)', autoA.eveningOt, 0);
check('auto close no evening ot', autoRow.eveningOt, 0);
check('auto close flag', autoRow.autoClosed, true);

const parsed = L.parseBackup(L.serialize(st));
check('backup ok', parsed.ok, true);
check('backup workers', parsed.workers, 3);
check('backup entries', parsed.entries, 6);

const bytes = E.buildMonthWorkbook(L, X, st, ['2026-12'], now);
fs.writeFileSync('/tmp/attendance-report.xlsx', Buffer.from(bytes));
console.log('Excel bytes =', bytes.length);
check('excel size', bytes.length > 2000, true);

const st3 = L.normalizeState(JSON.parse(JSON.stringify(st)));
L.checkIn(st3, m, ts(2026, 11, 30, 8, 0));
L.checkOut(st3, m, ts(2026, 11, 30, 16, 30));
const allBytes = E.buildMonthWorkbook(L, X, st3, L.availableMonths(st3), now);
fs.writeFileSync('/tmp/attendance-all.xlsx', Buffer.from(allBytes));
console.log('all months =', L.availableMonths(st3).join(','), 'bytes =', allBytes.length);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : '\n' + failures + ' CHECKS FAILED');
process.exit(failures === 0 ? 0 : 1);
