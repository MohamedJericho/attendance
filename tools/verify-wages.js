/* اختبار محرك الأجور - node */
const L = require('../logic.js');
const X = require('../xlsx.js');
const E = require('../export.js');
const fs = require('fs');

const t = (d, h, mi) => new Date(2026, 11, d, h, mi).getTime();
let fails = 0;
function check(label, actual, expected, tol) {
  const ok = typeof expected === 'number' ? Math.abs(actual - expected) <= (tol === undefined ? 0.01 : tol) : actual === expected;
  if (!ok) { fails++; console.log('FAIL', label, 'got', actual, 'expected', expected); }
  else console.log('ok  ', label, '=', actual);
}

// 1) شهر كامل بدون إضافي
const st = L.newState();
const catA = L.addCategory(st, 'نجار', 240).category;
const catB = L.addCategory(st, 'حداد', 300).category;
const w = L.addWorker(st, 'أحمد محمود', 'نجار', catA.id).worker;
for (let d = 1; d <= 4; d++) {
  L.checkIn(st, w.id, t(d, 8, 0));
  L.checkOut(st, w.id, t(d, 16, 30));
}
let ws = L.wageSummary(st, '2026-12', t(4, 20, 0));
let row = ws.workers.find(x => x.workerId === w.id);
check('1) أيام', row.days, 4);
check('1) الأساسي (4 × 240)', row.basePay, 960);
check('1) أجر الإضافي', row.otPay, 0);
check('1) الصافي', row.net, 960);

// 2) إضافي صباحي ومسائي
L.checkIn(st, w.id, t(5, 7, 20));
L.checkOut(st, w.id, t(5, 18, 0));
ws = L.wageSummary(st, '2026-12', t(5, 20, 0));
row = ws.workers.find(x => x.workerId === w.id);
check('2) ساعات الإضافي', row.otHours, 2.17, 0.01);
check('2) أجر الإضافي (2.17 × 30)', row.otPay, 65);
check('2) الأساسي', row.basePay, 1200);
check('2) الصافي', row.net, 1265);

// 3) تغيير الفئة في نص الشهر
L.setWorkerCategory(st, w.id, catB.id, '2026-12-06');
L.checkIn(st, w.id, t(6, 8, 0)); L.checkOut(st, w.id, t(6, 16, 30));
L.checkIn(st, w.id, t(7, 8, 0)); L.checkOut(st, w.id, t(7, 16, 30));
ws = L.wageSummary(st, '2026-12', t(7, 20, 0));
row = ws.workers.find(x => x.workerId === w.id);
check('3) الأساسي (1200 + 2×300)', row.basePay, 1800);
check('3) الفئة الحالية', row.categoryName, 'حداد');
check('3) يومية الشهر الحالية', row.dailyRate, 300);
check('3) الصافي', row.net, 1865);

// 4) خصم يدوي
L.addDeduction(st, w.id, 50, 'غياب بدون إذن', '2026-12-07');
ws = L.wageSummary(st, '2026-12', t(7, 21, 0));
row = ws.workers.find(x => x.workerId === w.id);
check('4) الخصومات اليدوية', row.manualDeductions, 50);
check('4) الصافي بعد الخصم', row.net, 1815);
check('4) عدد الخصومات', row.manualList.length, 1);

// 5) خصم المشي بدري بسعر ساعة الفئة الجديدة
L.checkIn(st, w.id, t(8, 8, 0));
L.checkOut(st, w.id, t(8, 16, 0));
ws = L.wageSummary(st, '2026-12', t(8, 20, 0));
row = ws.workers.find(x => x.workerId === w.id);
check('5) الأساسي', row.basePay, 2100);
check('5) خصم المشي بدري (0.5 × 37.5)', row.earlyDeduction, 19);
check('5) الصافي', row.net, 2096);

// 6) التقريب الدقيق
st.settings.rounding = 'exact';
ws = L.wageSummary(st, '2026-12', t(8, 20, 0));
row = ws.workers.find(x => x.workerId === w.id);
check('6) خصم بدري دقيق', row.earlyDeduction, 18.75);
check('6) الصافي الدقيق', row.net, 2096.35);

// 7) خصم الغياب
st.settings.chargeAbsence = true;
st.settings.restDay = 5; // الجمعة
ws = L.wageSummary(st, '2026-12', t(8, 20, 0));
row = ws.workers.find(x => x.workerId === w.id);
check('7) أيام الغياب (1-4 و 5 و 6-8 حضور)', row.absentDays, 0);
check('7) الصافي مع الغياب', row.net, 2096.35);
st.settings.chargeAbsence = false;

// 8) ملف Excel فيه ورقة أجور
const bytes = E.buildMonthWorkbook(L, X, st, ['2026-12'], t(8, 20, 0));
fs.writeFileSync('/tmp/wages-report.xlsx', Buffer.from(bytes));
check('8) حجم الملف', bytes.length > 4000, true);

console.log(fails === 0 ? '\nALL WAGE CHECKS PASSED' : '\n' + fails + ' CHECKS FAILED');
process.exit(fails ? 1 : 0);
