/* global sanjehAnalyze */
// Sanjeh popup: runs the analyzer on the active tab, turns signals into a checklist
// and a trust score. The user can correct any item; the score updates live.
'use strict';

const app = document.getElementById('app');
const fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

const ICONS = {
  source: 'M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z',
  date: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  author: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  ads: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12',
  claims: 'M12 3l9 16H3zM12 10v4M12 17h.01',
  site: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 11v6M12 7.5h.01',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  again: 'M4 12a8 8 0 0 1 14-5.3M20 4v5h-5M20 12a8 8 0 0 1-14 5.3M4 20v-5h5'
};
const svg = (d, cls = 'ic') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.appendChild(p);
  return s;
};
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}

// ---------- Scoring rules ----------
// status: 2 = yes (good), 1 = partly, 0 = no (bad)
const ITEMS = [
  { id: 'source', w: 25, q: 'منبع علمی دارد؟',
    tip: 'مطلب سلامتِ معتبر به پژوهش یا مرجع رسمی (مثل WHO، وزارت بهداشت، مقالهٔ داوری‌شده) ارجاع می‌دهد تا خودت بتوانی سرچشمه را ببینی.' },
  { id: 'date', w: 15, q: 'تاریخ دارد و به‌روز است؟',
    tip: 'دانش پزشکی زود عوض می‌شود. مطلبی که تاریخ ندارد یا چند سال از آن گذشته ممکن است توصیهٔ قدیمی بدهد.' },
  { id: 'author', w: 20, q: 'نویسنده یا بازبین متخصص است؟',
    tip: 'ببین چه کسی نوشته و آیا تخصص مرتبط دارد (پزشک، داروساز، متخصص تغذیه…). «بازبینی پزشکی» نشانهٔ خوبی است.' },
  { id: 'ads', w: 15, q: 'از تبلیغ و فروش مستقل است؟',
    tip: 'وقتی صفحه همان محصولی را می‌فروشد که از آن تعریف می‌کند، یا رپورتاژ آگهی است، ممکن است بی‌طرف نباشد.' },
  { id: 'claims', w: 15, q: 'لحنش متعادل است، نه اغراق‌آمیز؟',
    tip: 'عبارت‌هایی مثل «درمان قطعی»، «معجزه» یا «بدون عارضه» زنگ خطرند. علم معمولاً با احتیاط حرف می‌زند و عارضه‌ها را هم می‌گوید.' },
  { id: 'site', w: 10, q: 'سایت شفاف است؟',
    tip: 'صفحهٔ «درباره ما» و «تماس» نشان می‌دهد چه کسی پشت سایت است. دامنه‌های رسمی و دانشگاهی معمولاً پاسخ‌گوترند.' }
];

function evaluate(r) {
  const out = {};
  const now = Date.now();

  // 1. Sources
  { const s = r.sources; const n = s.schLinkCount + s.doiCount; const ev = [];
    if (s.schLinks.length) ev.push('پیوند به: ' + s.schLinks.slice(0, 3).join('، '));
    if (s.doiCount) ev.push(fa(s.doiCount) + ' شناسهٔ DOI');
    if (s.refHeading) ev.push('بخش «منابع» دارد');
    let st = 0;
    if (n >= 2 || (s.refHeading && n >= 1)) st = 2;
    else if (n === 1 || s.refHeading || s.inlineCite) st = 1;
    if (!ev.length) ev.push(s.inlineCite ? 'به پژوهش اشاره کرده ولی پیوند یا منبع مشخصی پیدا نشد' : 'منبع یا پیوند علمی پیدا نشد');
    out.source = { st, ev: ev.join(' · ') }; }

  // 2. Date
  { const d = r.date;
    if (!d.newest) out.date = { st: 0, ev: 'تاریخ انتشار یا به‌روزرسانی پیدا نشد' };
    else {
      const years = (now - d.newest) / (365.25 * 864e5);
      const when = new Date(d.newest).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
      const age = years < 1 ? 'کمتر از یک سال پیش' : fa(Math.floor(years)) + ' سال پیش';
      out.date = { st: years <= 3 ? 2 : years <= 6 ? 1 : 0, ev: `${when} (${age})` };
    } }

  // 3. Author
  { const a = r.author; const ev = [];
    if (a.authors.length) ev.push('نویسنده: ' + a.authors.slice(0, 2).join('، '));
    if (a.reviewers.length) ev.push('بازبین: ' + a.reviewers.join('، '));
    else if (a.reviewedText) ev.push('اشاره به بازبینی علمی/پزشکی');
    let st = 0;
    if (a.expertAuthor || a.reviewers.length || a.reviewedText || a.bylineExpert || (a.authors.length && a.credLd)) st = 2;
    else if (a.authors.length) st = 1;
    if (!ev.length) ev.push(a.bylineExpert ? 'نام یک پزشک در متن آمده' : 'نام نویسنده پیدا نشد');
    else if (st === 1) ev.push('تخصص نویسنده مشخص نیست');
    out.author = { st, ev: ev.join(' · ') }; }

  // 4. Ads & commerce (here 2 = independent)
  { const a = r.ads; const ev = [];
    const selling = a.productLd || a.shopWords >= 3 || a.priceCount >= 3 || a.affiliate >= 3;
    if (a.sponsored) ev.push('نشانهٔ رپورتاژ یا محتوای تبلیغاتی');
    if (selling) ev.push('صفحه چیزی می‌فروشد (قیمت، خرید، سبد)');
    if (a.adNets.length || a.adSlots) ev.push(a.adNets.length ? 'شبکهٔ تبلیغاتی: ' + a.adNets.join('، ') : 'جای تبلیغ در صفحه');
    let st = 2;
    if (a.sponsored || selling) st = 0;
    else if (a.adNets.length || a.adSlots >= 2 || a.affiliate) st = 1;
    if (!ev.length) ev.push('تبلیغ یا فروش آشکاری دیده نشد');
    out.ads = { st, ev: ev.join(' · ') }; }

  // 5. Claims
  { const c = r.claims; const n = c.hypeHits.length; const ev = [];
    if (n) ev.push('عبارت‌های هشدار: «' + c.hypeHits.slice(0, 4).join('»، «') + '»');
    if (c.balanced) ev.push('به عارضه یا مشورت با پزشک اشاره کرده');
    let st = n === 0 ? 2 : n <= 2 ? 1 : 0;
    if (c.balanced && st < 2 && n <= 2) st = Math.min(2, st + 1);
    if (!ev.length) ev.push('ادعای اغراق‌آمیزی پیدا نشد');
    out.claims = { st, ev: ev.join(' · ') }; }

  // 6. Site
  { const s = r.site; const ev = [];
    if (s.official) ev.push('دامنهٔ رسمی/دانشگاهی');
    if (s.about) ev.push('«درباره ما»'); if (s.contact) ev.push('«تماس»');
    if (s.editorial) ev.push('سیاست تحریریه'); if (s.trustSeal) ev.push('نماد اعتماد');
    if (!r.https) ev.push('بدون HTTPS');
    let pts = (s.about ? 1 : 0) + (s.contact ? 1 : 0) + (s.editorial ? 1 : 0) + (s.official ? 2 : 0);
    let st = pts >= 2 ? 2 : pts === 1 ? 1 : 0;
    if (!r.https) st = Math.min(st, 1);
    if (!ev.length) ev.push('اطلاعاتی دربارهٔ گردانندهٔ سایت پیدا نشد');
    out.site = { st, ev: ev.join(' · ') }; }

  return out;
}

function scoreOf(states, official) {
  let s = 0;
  for (const it of ITEMS) s += it.w * (states[it.id] / 2);
  if (official) s = Math.min(100, s + 5);
  return Math.round(s);
}
const band = (s) => s >= 75 ? { k: 'good', t: 'قابل اعتمادتر', d: 'نشانه‌های اعتبار خوبی دارد. باز هم برای تصمیم درمانی با پزشک مشورت کن.' }
  : s >= 45 ? { k: 'mid', t: 'با احتیاط بخوان', d: 'بعضی نشانه‌ها کم است. ادعای مهم را در یک منبع رسمی هم چک کن.' }
    : { k: 'low', t: 'مشکوک', d: 'نشانه‌های اعتبار کم است. به این صفحه برای تصمیم سلامت تکیه نکن.' };

// ---------- Rendering ----------
const LABELS = ['نه', 'تا حدی', 'بله'];
let model = null; // { r, auto, states }

function ring(score) {
  const R = 46, C = 2 * Math.PI * R;
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 108 108'); s.setAttribute('class', 'ring');
  s.setAttribute('aria-hidden', 'true');
  const mk = (cls) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', 54); c.setAttribute('cy', 54); c.setAttribute('r', R); c.setAttribute('class', cls); return c; };
  const track = mk('track'), bar = mk('bar');
  bar.style.strokeDasharray = C; bar.style.strokeDashoffset = C;
  if (score <= 0) bar.style.opacity = '0';
  s.append(track, bar);
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.strokeDashoffset = C * (1 - score / 100); }));
  return s;
}

function countUp(el, to) {
  const from = +(el.dataset.v || 0); el.dataset.v = to;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fa(to); return; }
  const t0 = performance.now(), dur = 700;
  const step = (t) => { const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3); el.textContent = fa(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

function brand() {
  return h('header', { class: 'brand' },
    h('img', { src: 'icons/icon-48.png', alt: '' }),
    h('div', {}, h('b', {}, 'سنجه'), h('span', { class: 'sub' }, 'اعتبارسنج اطلاعات سلامت')));
}

function renderMessage(title, text, retry) {
  app.replaceChildren(brand(), h('section', { class: 'glass msg fade' }, svg(ICONS.info, 'ic big'), h('b', {}, title), h('p', { class: 'sub' }, text),
    retry ? h('button', { type: 'button', class: 'primary', onclick: run }, 'دوباره امتحان کن') : null));
}

function renderLoading() {
  app.replaceChildren(brand(), h('section', { class: 'glass msg' }, h('div', { class: 'spin', 'aria-hidden': 'true' }), h('p', { class: 'sub' }, 'در حال سنجیدن این صفحه…')));
}

function summaryText() {
  const { r, states } = model; const sc = scoreOf(states, r.site.official); const b = band(sc);
  const lines = ITEMS.map((it) => `${states[it.id] === 2 ? '✓' : states[it.id] === 1 ? '◐' : '✗'} ${it.q} ${LABELS[states[it.id]]}`);
  return `سنجه | ${r.title || r.host}\n${r.host}\nنمرهٔ اعتماد: ${fa(sc)} از ${fa(100)} (${b.t})\n${lines.join('\n')}\nاین نمره راهنماست، نه حکم قطعی.`;
}

function render() {
  const { r, auto, states } = model;
  const sc = scoreOf(states, r.site.official); const b = band(sc);

  const num = h('span', { class: 'num' }, fa(0));
  const scoreCard = h('section', { class: 'glass score ' + b.k + ' fade' },
    h('div', { class: 'gauge' }, ring(sc), h('div', { class: 'center' }, num, h('small', {}, 'از ' + fa(100)))),
    h('div', { class: 'verdict' },
      h('b', {}, b.t),
      h('p', {}, b.d),
      h('p', { class: 'host', dir: 'ltr' }, r.host)));

  const notHealth = r.words > 80 && r.healthHits < 3;
  const list = h('ol', { class: 'list' }, ITEMS.map((it, i) => {
    const st = states[it.id]; const changed = st !== auto[it.id].st;
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': it.q },
      [2, 1, 0].map((v) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(st === v), class: 'v' + v + (st === v ? ' on' : ''),
        onclick: () => { states[it.id] = v; render(); }
      }, LABELS[v])));
    return h('li', { class: 'item s' + st + ' fade', style: `animation-delay:${60 + i * 45}ms` },
      h('div', { class: 'row' },
        h('span', { class: 'dot' }, svg(ICONS[it.id])),
        h('div', { class: 'q' }, h('b', {}, it.q), h('span', { class: 'ev' }, auto[it.id].ev, changed ? h('em', {}, ' · اصلاح‌شده توسط تو') : null))),
      h('div', { class: 'row2' }, seg,
        h('details', {}, h('summary', {}, 'چرا مهم است؟'), h('p', {}, it.tip))));
  }));

  const toast = h('span', { class: 'toast', role: 'status' });
  app.replaceChildren(...[
    brand(),
    scoreCard,
    notHealth ? h('p', { class: 'note fade' }, 'به نظر می‌رسد این صفحه دربارهٔ سلامت نیست؛ نتیجه را با احتیاط ببین.') : null,
    h('p', { class: 'hint' }, 'سنجه خودکار حدس زده. اگر چیزی را درست ندیده، خودت اصلاحش کن.'),
    list,
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary', onclick: async () => {
        try { await navigator.clipboard.writeText(summaryText()); toast.textContent = 'خلاصه کپی شد'; } catch (e) { toast.textContent = 'کپی نشد'; }
        toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 1600);
      } }, svg(ICONS.copy), 'کپی خلاصه'),
      h('button', { type: 'button', onclick: run }, svg(ICONS.again), 'سنجش دوباره'), toast),
    h('footer', { class: 'foot' },
      h('p', {}, 'این نمره یک راهنمای سواد سلامت است، نه حکم قطعی و نه جایگزین نظر پزشک.'),
      h('p', {}, 'خصوصی: صفحه فقط روی همین دستگاه و فقط وقتی تو کلیک کنی خوانده می‌شود. چیزی ارسال یا ذخیره نمی‌شود.'))].filter(Boolean));
  countUp(num, sc);
}

async function run() {
  renderLoading();
  let tab;
  try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch (e) { /* ignore */ }
  if (!tab || !/^https?:/.test(tab.url || 'https:')) {
    renderMessage('این صفحه قابل سنجش نیست', 'سنجه فقط روی صفحه‌های وب معمولی (http یا https) کار می‌کند، نه صفحه‌های داخلی مرورگر یا فروشگاه افزونه‌ها.', false);
    return;
  }
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: sanjehAnalyze });
    const r = res && res.result;
    if (!r) throw new Error('empty');
    const auto = evaluate(r);
    const states = Object.fromEntries(ITEMS.map((it) => [it.id, auto[it.id].st]));
    model = { r, auto, states };
    render();
  } catch (e) {
    renderMessage('خواندن صفحه ممکن نشد', 'مرورگر اجازهٔ خواندن این صفحه را نداد (مثلاً فروشگاه افزونه‌ها یا فایل PDF). صفحه را تازه کن و دوباره امتحان کن.', true);
  }
}

if (typeof chrome !== 'undefined' && chrome.tabs) run();
else if (window.__SANJEH_DEMO__) { const r = window.__SANJEH_DEMO__; const auto = evaluate(r); model = { r, auto, states: Object.fromEntries(ITEMS.map((it) => [it.id, auto[it.id].st])) }; render(); }
