/* تحقق في متصفح Chrome على مقاس موبايل - تفاعل حقيقي */
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const L = require('../logic.js');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'screenshots');
const DL = '/tmp/dl';
const PORT = 8142;
const FIXED_NOW = new Date(2026, 11, 11, 12, 30, 0, 0).getTime();
const results = [];
const ok = (name, cond, extra) => { results.push({ name, pass: !!cond, extra: extra || '' }); console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function seedState() {
  const st = L.newState();
  L.addWorker(st, 'أحمد محمود', 'ميكانيكي');
  L.addWorker(st, 'محمود سيد', 'كهربائي');
  L.addWorker(st, 'سامح فؤاد', 'مساعد');
  L.addWorker(st, 'كريم عادل', 'حداد');
  const id = n => L.activeWorkers(st).find(w => w.name === n).id;
  const a = id('أحمد محمود'), m = id('محمود سيد'), s = id('سامح فؤاد'), k = id('كريم عادل');
  const t = (d, h, mi) => new Date(2026, 11, d, h, mi).getTime();
  const plan = [
    [1, a, [8, 0], [16, 30]], [1, m, [8, 5], [16, 30]], [1, s, [8, 0], [16, 0]],
    [2, a, [7, 45], [17, 15]], [2, m, [8, 0], [16, 30]], [2, k, [8, 0], [16, 30]],
    [3, a, [8, 0], [16, 30]], [3, s, [8, 15], [16, 30]], [3, k, [8, 0], [16, 30]],
    [6, a, [8, 0], [16, 30]], [6, m, [8, 0], [16, 30]], [6, s, [8, 0], [16, 30]], [6, k, [8, 0], [16, 30]],
    [7, a, [7, 30], [18, 30]], [7, m, [8, 0], [16, 30]], [7, k, [8, 0], [16, 30]],
    [8, a, [8, 0], [16, 30]], [8, m, [8, 10], [16, 30]], [8, s, [8, 0], [16, 30]], [8, k, [8, 0], [16, 0]],
    [9, a, [8, 0], [16, 30]], [9, m, [8, 0], [17, 0]], [9, s, [8, 0], [16, 30]], [9, k, [8, 0], [16, 30]],
    [10, a, [8, 0], [16, 30]], [10, m, [8, 0], [16, 30]], [10, s, [8, 0], [16, 30]], [10, k, [8, 0], [16, 30]]
  ];
  plan.forEach(function (row) {
    L.checkIn(st, row[1], t(row[0], row[2][0], row[2][1]));
    L.checkOut(st, row[1], t(row[0], row[3][0], row[3][1]));
  });
  L.checkIn(st, a, t(11, 7, 40));
  L.checkOut(st, a, t(11, 17, 15));
  L.checkIn(st, m, t(11, 8, 10));
  L.checkOut(st, m, t(11, 16, 30));
  L.checkIn(st, s, t(11, 8, 0));
  L.checkOut(st, s, t(11, 15, 30));
  return st;
}

(async () => {
  fs.rmSync(DL, { recursive: true, force: true });
  fs.mkdirSync(DL, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'seed.json'), JSON.stringify(seedState()));

  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  await sleep(900);
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const client = await page.createCDPSession();
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });

  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));


  const injectHelper = () => page.addScriptTag({ content: 'window.$q=function(s){return document.querySelectorAll(s)[0]||null;};' });
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded' });
  await injectHelper();
  await sleep(900);
  ok('الصفحة فتحت', await page.evaluate(() => !!document.getElementById('view')));
  ok('الاتجاه RTL', await page.evaluate(() => document.documentElement.dir === 'rtl'));

  // إضافة 3 عمال من الواجهة
  for (const pair of [['أحمد محمود', 'ميكانيكي'], ['محمود سيد', 'كهربائي'], ['سامح فؤاد', 'مساعد']]) {
    await page.evaluate(() => window.$q('[data-act="add-worker"]').click());
    await sleep(350);
    await page.evaluate((name) => {
      const n = window.$q('#wf-name');
      const j = window.$q('#wf-job');
      n.value = name[0]; n.dispatchEvent(new Event('input', { bubbles: true }));
      j.value = name[1]; j.dispatchEvent(new Event('input', { bubbles: true }));
    }, pair);
    await page.evaluate(() => window.$q('[data-act="wf-save"]').click());
    await sleep(400);
  }
  const wc = await page.evaluate(() => window.__hodoor.getState().workers.length);
  ok('إضافة 3 عمال من الواجهة', wc === 3, 'workers=' + wc);

  // دخول
  await page.evaluate(() => document.querySelectorAll('[data-act="toggle"]')[0].click());
  await sleep(400);
  let open = await page.evaluate(() => Object.values(window.__hodoor.getState().entries).filter(e => e.outTs === null).length);
  ok('دخول بدوسة واحدة', open === 1, 'open=' + open);
  ok('الزر بقى خروج', await page.evaluate(() => !!window.$q('.tapbtn.out')));
  // خروج
  await page.evaluate(() => document.querySelectorAll('[data-act="toggle"]')[0].click());
  await sleep(400);
  open = await page.evaluate(() => Object.values(window.__hodoor.getState().entries).filter(e => e.outTs === null).length);
  ok('خروج بدوسة واحدة', open === 0, 'open=' + open);

  // إعادة تحميل
  await page.reload({ waitUntil: 'domcontentloaded' });
  await injectHelper();
  await sleep(900);
  const after = await page.evaluate(() => ({ w: window.__hodoor.getState().workers.length, e: Object.keys(window.__hodoor.getState().entries).length }));
  ok('البيانات فضلت بعد إعادة التحميل', after.w === 3 && after.e === 1, JSON.stringify(after));

  // شهر كامل من البيانات عبر ملف seed.json
  await page.evaluate(async () => {
    const r = await fetch('seed.json');
    const s = await r.json();
    window.__hodoor.setState(s);
    return true;
  });
  await sleep(800);
  await page.screenshot({ path: path.join(SHOTS, '01-today.png'), fullPage: true });
  const todayText = await page.evaluate(() => document.getElementById('view').innerText);
  ok('شاشة اليوم فيها اسم عامل', todayText.includes('أحمد محمود'));
  ok('شاشة اليوم فيها حالة خروج', todayText.includes('خرج'));
  ok('شاشة اليوم فيها خصم', todayText.includes('خصم'));
  ok('شاشة اليوم فيها إضافي صباحي', todayText.includes('صباحي'));

  // الشهر
  await page.evaluate(() => window.$q('.tab[data-view="month"]').click());
  await sleep(600);
  await page.screenshot({ path: path.join(SHOTS, '02-month.png'), fullPage: true });
  const monthText = await page.evaluate(() => document.getElementById('view').innerText);
  ok('شاشة الشهر فيها إجمالي', monthText.includes('إجمالي الشهر'));
  const totals = await page.evaluate(() => window.Hodoor.monthSummary(window.__hodoor.getState(), '2026-12', Date.now()).totals);
  ok('حساب الشهر في المتصفح', totals.days > 20, 'days=' + totals.days + ' hours=' + totals.hours);

  await page.evaluate(() => document.querySelectorAll('.mcard')[0].click());
  await sleep(600);
  await page.screenshot({ path: path.join(SHOTS, '03-worker-detail.png') });
  const modalText = await page.evaluate(() => { const m = window.$q('.modal'); return m ? m.innerText : ''; });
  ok('تفاصيل العامل فيها أيام', modalText.length > 40);
  await page.evaluate(() => { const b = window.$q('.modal-backdrop'); if (b) b.click(); });
  await sleep(400);

  // تصدير Excel
  await page.evaluate(() => window.$q('[data-act="export-month"]').click());
  let file = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const files = fs.readdirSync(DL).filter(f => f.endsWith('.xlsx'));
    if (files.length) { file = path.join(DL, files[0]); break; }
  }
  ok('نزل ملف Excel من الزرار', !!file, file || 'لا يوجد');
  if (file) { fs.copyFileSync(file, '/tmp/ui-export.xlsx'); ok('حجم الملف معقول', fs.statSync(file).size > 3000, fs.statSync(file).size + ' bytes'); }

  // العمال والإعدادات
  await page.evaluate(() => window.$q('.tab[data-view="workers"]').click());
  await sleep(500);
  await page.screenshot({ path: path.join(SHOTS, '04-workers.png'), fullPage: true });
  await page.evaluate(() => window.$q('.tab[data-view="settings"]').click());
  await sleep(500);
  await page.screenshot({ path: path.join(SHOTS, '05-settings.png'), fullPage: true });
  const settingsText = await page.evaluate(() => document.getElementById('view').innerText);
  ok('الإعدادات فيها بداية الشيفت', settingsText.includes('بداية الشيفت'));
  ok('الإعدادات فيها الاستراحة', settingsText.includes('الاستراحة'));
  ok('الإعدادات فيها اليوم الكامل', settingsText.includes('اليوم الكامل'));

  await page.evaluate(() => {
    const i = window.$q('[data-set="shiftEnd"]');
    i.value = '17:00';
    i.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(500);
  const endSaved = await page.evaluate(() => window.__hodoor.getState().settings.shiftEnd);
  ok('تغيير نهاية الشيفت اتحفظ', endSaved === '17:00', endSaved);
  await page.evaluate(() => {
    const i = window.$q('[data-set="shiftEnd"]');
    i.value = '16:30';
    i.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(400);

  // نسخة احتياطية
  await page.evaluate(() => window.$q('[data-act="backup"]').click());
  let backup = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const files = fs.readdirSync(DL).filter(f => f.endsWith('.json'));
    if (files.length) { backup = path.join(DL, files[0]); break; }
  }
  ok('نزل ملف النسخة الاحتياطية', !!backup, backup || 'لا يوجد');
  if (backup) {
    const parsed = L.parseBackup(fs.readFileSync(backup, 'utf8'));
    ok('النسخة الاحتياطية سليمة', parsed.ok && parsed.workers === 4, JSON.stringify({ ok: parsed.ok, w: parsed.workers, e: parsed.entries }));
  }

  // أوفلاين
  await sleep(1500);
  const sw = await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length));
  ok('service worker اتسجل', sw > 0, 'registrations=' + sw);
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  await injectHelper().catch(() => {});
  await sleep(1800);
  const offlineOk = await page.evaluate(() => { const v = document.getElementById('view'); return !!(v && v.innerText.length > 20); });
  ok('التطبيق فتح بدون نت', offlineOk);
  await page.setOfflineMode(false);

  // حذف بتأكيد + تراجع
  await page.evaluate(() => window.$q('.tab[data-view="workers"]').click());
  await sleep(500);
  await page.evaluate(() => window.$q('[data-act="delete-worker"]').click());
  await sleep(600);
  const confirmText = await page.evaluate(() => { const m = window.$q('.modal'); return m ? m.innerText : ''; });
  ok('الحذف بيطلب تأكيد', confirmText.includes('حذف'));
  await page.evaluate(() => window.$q('[data-act="confirm-yes"]').click());
  await sleep(600);
  const left = await page.evaluate(() => window.Hodoor.activeWorkers(window.__hodoor.getState()).length);
  ok('العامل اتشال بعد التأكيد', left === 3, 'active=' + left);
  await page.evaluate(() => document.getElementById('undo-btn').click());
  await sleep(600);
  const back = await page.evaluate(() => window.Hodoor.activeWorkers(window.__hodoor.getState()).length);
  ok('التراجع رجّع العامل', back === 4, 'active=' + back);

  ok('مفيش أخطاء في الكونسول', errors.length === 0, errors.slice(0, 2).join(' | '));
  fs.writeFileSync('/tmp/browser-results.json', JSON.stringify(results, null, 2));
  const failed = results.filter(r => !r.pass).length;
  console.log('\n' + (failed ? failed + ' FAILED' : 'ALL BROWSER CHECKS PASSED'));
  await browser.close();
  server.kill();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e && e.message); process.exit(2); });
