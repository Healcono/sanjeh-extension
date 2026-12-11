// Sanjeh page analyzer. This function is injected into the active tab only when the
// user clicks the toolbar button (activeTab). It reads the page locally and returns
// plain signals. Nothing leaves the device. It must stay self-contained.
/* exported sanjehAnalyze */
function sanjehAnalyze() {
  const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹', AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const norm = (s) => String(s || '')
    .replace(/[۰-۹]/g, (d) => FA_DIGITS.indexOf(d))
    .replace(/[٠-٩]/g, (d) => AR_DIGITS.indexOf(d))
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ');
  const clip = (s, n = 90) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const uniq = (a) => [...new Set(a.filter(Boolean))];

  const body = document.body;
  const rawText = body ? (body.innerText || body.textContent || '') : '';
  const text = norm(rawText).slice(0, 300000);
  const low = text.toLowerCase();
  const host = location.hostname.replace(/^www\./, '').toLowerCase();
  const title = document.title || '';

  // ---------- JSON-LD ----------
  const ld = [];
  const walk = (j) => {
    if (Array.isArray(j)) j.forEach(walk);
    else if (j && typeof j === 'object') { ld.push(j); if (j['@graph']) walk(j['@graph']); if (j.mainEntity) walk(j.mainEntity); }
  };
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { walk(JSON.parse(s.textContent)); } catch (e) { /* ignore broken JSON-LD */ }
  }
  const ldVals = (key) => ld.flatMap((o) => (o[key] == null ? [] : [].concat(o[key])));
  const nameOf = (v) => (typeof v === 'string' ? v : v && (v.name || [v.givenName, v.familyName].filter(Boolean).join(' '))) || '';
  const meta = (...names) => uniq(names.flatMap((n) =>
    [...document.querySelectorAll(`meta[name="${n}" i],meta[property="${n}" i],meta[itemprop="${n}" i]`)].map((m) => m.content)));

  // ---------- Links ----------
  const links = [...document.querySelectorAll('a[href]')].slice(0, 4000).map((a) => {
    let h = '', u = '';
    try { const url = new URL(a.href, location.href); h = url.hostname.replace(/^www\./, '').toLowerCase(); u = url.href; } catch (e) { /* skip */ }
    return { host: h, href: u, text: norm(a.textContent || '').trim().toLowerCase() };
  });

  // ---------- 1. Sources ----------
  const SCHOLARLY = [
    'pubmed.ncbi.nlm.nih.gov', 'ncbi.nlm.nih.gov', 'nih.gov', 'doi.org', 'who.int', 'cdc.gov', 'cochranelibrary.com',
    'cochrane.org', 'nejm.org', 'thelancet.com', 'bmj.com', 'jamanetwork.com', 'nature.com', 'sciencedirect.com',
    'springer.com', 'link.springer.com', 'wiley.com', 'onlinelibrary.wiley.com', 'tandfonline.com', 'frontiersin.org',
    'mdpi.com', 'plos.org', 'journals.plos.org', 'academic.oup.com', 'cambridge.org', 'sagepub.com', 'scholar.google.com',
    'medlineplus.gov', 'fda.gov', 'nhs.uk', 'nice.org.uk', 'mayoclinic.org', 'clevelandclinic.org', 'hopkinsmedicine.org',
    'uptodate.com', 'cancer.gov', 'cancer.org', 'heart.org', 'diabetes.org', 'europepmc.org', 'researchgate.net',
    'behdasht.gov.ir', 'ir.ac', 'sid.ir', 'magiran.com', 'civilica.com', 'irandoc.ac.ir', 'fda.gov.ir', 'ttac.ir', 'tums.ac.ir',
    'sbmu.ac.ir', 'iums.ac.ir', 'mui.ac.ir', 'sums.ac.ir', 'mums.ac.ir', 'tbzmed.ac.ir', 'modares.ac.ir'
  ];
  const isScholarly = (h) => !!h && h !== host && (SCHOLARLY.some((d) => h === d || h.endsWith('.' + d)) || /\.(gov|edu|ac\.ir|gov\.ir|ac\.uk|edu\.au|gov\.uk)$/.test(h));
  const schLinks = uniq(links.filter((l) => isScholarly(l.host)).map((l) => l.host));
  const schLinkCount = uniq(links.filter((l) => isScholarly(l.host)).map((l) => l.href)).length;
  const doiCount = (text.match(/\b10\.\d{4,9}\/[^\s]+/g) || []).length;
  const refHeading = /(^|\n)\s*(منابع|منبع|مراجع|رفرنس(ها)?|references?|sources?|bibliography|citations?)\s*[:：]?\s*(\n|$)/i.test(text)
    || [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,strong,b,summary')].some((e) => /^\s*(منابع|منبع|مراجع|references?|sources?)\s*[:：]?\s*$/i.test(norm(e.textContent)));
  const inlineCite = /(به گزارش|بر اساس (مطالعه|پژوهش|تحقیق)|طبق (مطالعه|پژوهش|تحقیق)|according to (a )?(study|research)|published in)/i.test(text);

  // ---------- 2. Date ----------
  const now = Date.now();
  const okDate = (d) => d instanceof Date && !isNaN(d) && d.getFullYear() > 1995 && d.getTime() < now + 864e5;
  const dates = [];
  const pushDate = (v, kind, src) => { const d = new Date(v); if (okDate(d)) dates.push({ t: d.getTime(), kind, src }); };
  for (const v of ldVals('dateModified')) pushDate(v, 'mod', 'ld');
  for (const v of ldVals('lastReviewed')) pushDate(v, 'rev', 'ld');
  for (const v of ldVals('datePublished')) pushDate(v, 'pub', 'ld');
  for (const v of meta('article:modified_time', 'og:updated_time', 'last-modified', 'dateModified')) pushDate(v, 'mod', 'meta');
  for (const v of meta('article:published_time', 'datePublished', 'date', 'dc.date', 'dc.date.issued', 'citation_publication_date', 'pubdate', 'publish-date')) pushDate(v, 'pub', 'meta');
  for (const t of [...document.querySelectorAll('time[datetime]')].slice(0, 20)) pushDate(t.getAttribute('datetime'), 'pub', 'time');

  // Jalali (Persian) dates written in the page, e.g. 1403/05/12 or ۱۲ مرداد ۱۴۰۳
  const j2g = (jy, jm, jd) => {
    jy += 1595;
    let days = -355668 + 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
    let gy = 400 * Math.floor(days / 146097); days %= 146097;
    if (days > 36524) { gy += 100 * Math.floor(--days / 36524); days %= 36524; if (days >= 365) days++; }
    gy += 4 * Math.floor(days / 1461); days %= 1461;
    if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
    let gd = days + 1;
    const sal = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let gm = 0; for (gm = 0; gm < 13 && gd > sal[gm]; gm++) gd -= sal[gm];
    return new Date(gy, gm - 1, gd);
  };
  const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  const head = text.slice(0, 20000);
  for (const m of head.matchAll(/\b(13[89]\d|140\d|141\d)[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/g)) {
    const mo = +m[2], da = +m[3]; if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) { const d = j2g(+m[1], mo, da); if (okDate(d)) dates.push({ t: d.getTime(), kind: 'txt', src: 'text' }); }
  }
  const mre = new RegExp('(\\d{1,2})\\s+(' + MONTHS.join('|') + ')\\s+(13[89]\\d|140\\d|141\\d)', 'g');
  for (const m of head.matchAll(mre)) { const d = j2g(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1]); if (okDate(d)) dates.push({ t: d.getTime(), kind: 'txt', src: 'text' }); }
  for (const m of head.matchAll(/\b(20[0-3]\d)[\/\-.](0?[1-9]|1[0-2])[\/\-.](0?[1-9]|[12]\d|3[01])\b/g)) pushDate(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, 'txt', 'text');
  for (const m of head.matchAll(/\b(?:updated|published|reviewed|last reviewed)[:\s]+([A-Z][a-z]+\.? \d{1,2},? \d{4}|\d{1,2} [A-Z][a-z]+ \d{4})/gi)) pushDate(m[1], 'txt', 'text');
  const structured = dates.filter((d) => d.src !== 'text');
  const pool = structured.length ? structured : dates;
  const newest = pool.length ? Math.max(...pool.map((d) => d.t)) : null;

  // ---------- 3. Author & expertise ----------
  let authors = [];
  for (const a of ldVals('author')) authors.push(nameOf(a));
  authors.push(...meta('author', 'article:author', 'citation_author', 'dc.creator'));
  for (const e of [...document.querySelectorAll('[rel~="author"],[itemprop="author"],.author,.byline,.post-author,.entry-author,.author-name,[class*="author-name"],[class*="byline"]')].slice(0, 10)) authors.push(e.textContent);
  authors = uniq(authors.map((a) => clip(norm(a), 70)).filter((a) => a && a.length > 1 && !/^https?:/.test(a)));
  const reviewers = uniq([...ldVals('reviewedBy').map(nameOf), ...ldVals('medicalReviewer').map(nameOf)].map((a) => clip(norm(a), 70)));
  const credLd = ld.some((o) => o.hasCredential || o.medicalSpecialty || /Physician|MedicalOrganization|Hospital/i.test([].concat(o['@type'] || []).join(' ')))
    || ldVals('author').some((a) => a && typeof a === 'object' && (a.hasCredential || a.jobTitle || a.honorificPrefix || a.alumniOf));
  const EXPERT = /(دکتر|دكتر|پزشک|متخصص|فوق ?تخصص|جراح|داروساز|دکترای|کارشناس ارشد|کارشناس|پرستار|ماما|روانشناس|روان ?پزشک|متخصص تغذیه|دندانپزشک|استاد|دانشیار|استادیار|عضو هیئت علمی|\bdr\.?\s|\bm\.?d\.?\b|\bph\.?d\b|\bpharm\.?d\b|\bmph\b|\bmsc\b|\brn\b|\brd\b|\bdo\b|\bnp\b|\bfacp\b|professor|physician|dietitian|nutritionist|psychologist|nurse|pharmacist|surgeon)/i;
  const expertAuthor = authors.some((a) => EXPERT.test(a));
  const reviewedText = /(بازبینی (علمی|پزشکی)|تایید (علمی|پزشکی)|تأیید (علمی|پزشکی)|بازبینی شده توسط|تایید شده توسط|تأیید شده توسط|زیر نظر دکتر|medically reviewed|reviewed by|fact[- ]checked by)/i.test(head);
  const bylineExpert = /(نویسنده|نوشته|تهیه|گردآوری|ترجمه)\s*(:|توسط)?\s*(دکتر|dr\.?)\s*\S+/i.test(head) || /\bby\s+dr\.?\s+\w+/i.test(head);

  // ---------- 4. Ads & commercial intent ----------
  const AD_HOSTS = ['googlesyndication', 'doubleclick', 'adservice.google', 'googleadservices', 'amazon-adsystem', 'taboola', 'outbrain', 'criteo', 'adnxs',
    'yektanet', 'mediaad', 'adivery', 'tapsell', 'sabavision', 'anetwork', 'kaprila', 'deema', 'popads', 'propellerads', 'adsterra', 'mgid', 'revcontent', 'media.net', 'zedo'];
  const srcs = [...document.querySelectorAll('script[src],iframe[src],img[src]')].slice(0, 3000).map((e) => (e.getAttribute('src') || '').toLowerCase());
  const adNets = uniq(AD_HOSTS.filter((h) => srcs.some((s) => s.includes(h))));
  const adSlots = document.querySelectorAll('ins.adsbygoogle,[id^="div-gpt-ad"],[class*="yektanet"],[id*="yektanet"],[id^="mediaad"],[class*="advert"],[id*="advert"],[class~="ads"],[class~="ad-banner"],[class*="sponsor"]').length;
  const sponsored = /(رپورتاژ|رپرتاژ|محتوای (حمایت ?شده|تبلیغاتی)|آگهی|sponsored( content)?|advertorial|paid partnership|\bpromoted\b)/i.test(head + ' ' + norm(title));
  const shopWords = (low.match(/(افزودن به سبد|خرید (آنلاین|محصول)?|سفارش (دهید|بدهید|آنلاین)|همین حالا بخرید|ثبت سفارش|قیمت|تخفیف|کد تخفیف|add to cart|buy now|order now|shop now|discount|coupon)/g) || []).length;
  const priceCount = (text.match(/\d[\d,٬.]*\s*(تومان|ریال|\$|usd)/gi) || []).length + (text.match(/(\$|€|£)\s?\d/g) || []).length;
  const affiliate = links.filter((l) => /(amzn\.to|amazon\.[a-z.]+\/.*tag=|digikala\.com\/product|tag=|aff(iliate)?[_=]|ref=|utm_medium=affiliate)/i.test(l.href)).length;
  const productLd = ld.some((o) => /\b(Product|Offer|Store)\b/.test([].concat(o['@type'] || []).join(' ')));

  // ---------- 5. Exaggerated claims ----------
  const HYPE = [
    'درمان قطعی', 'درمان صددرصد', 'درمان 100', '100 درصد', '۱۰۰٪', '100%', 'معجزه', 'معجزه آسا', 'بدون عارضه', 'بی عارضه', 'هیچ عارضه',
    'کاملا طبیعی و بی خطر', 'بدون نیاز به دارو', 'بدون نیاز به پزشک', 'بدون جراحی', 'تضمینی', 'تضمین', 'فوری', 'یک شبه', 'در یک هفته', 'در 7 روز',
    'راز ', 'رازی که پزشکان', 'پزشکان نمی خواهند', 'پزشکان به شما نمی گویند', 'شگفت انگیز', 'باورنکردنی', 'جادویی', 'ریشه کن', 'برای همیشه',
    'miracle', 'cure-all', 'guaranteed', '100% natural', 'no side effects', 'doctors hate', 'secret', 'detox', 'instant results', 'overnight', 'permanently cure'
  ].map((w) => norm(w).toLowerCase());
  const hypeSrc = low + ' ' + norm(title).toLowerCase();
  let hypeHits = uniq(HYPE.filter((w) => hypeSrc.includes(w)).map((w) => w.trim()));
  hypeHits = hypeHits.filter((w) => !hypeHits.some((o) => o !== w && o.includes(w)));
  const balanced = /(با پزشک (خود )?مشورت|مشورت با پزشک|جایگزین (توصیه|مشاوره|نظر) (پزشک|پزشکی)|به پزشک مراجعه|قبل از مصرف|عوارض جانبی|محدودیت(های)? (این )?(مطالعه|پژوهش)|نیاز به (مطالعات|پژوهش) بیشتر|consult (your|a) (doctor|physician|healthcare)|not a substitute|side effects|more research is needed)/i.test(text);

  // ---------- 6. Site transparency ----------
  const linkHas = (re) => links.some((l) => re.test(l.text) || re.test(l.href));
  const about = linkHas(/(درباره ما|درباره|about( us)?|\/about)/i);
  const contact = linkHas(/(تماس با ما|ارتباط با ما|تماس|contact( us)?|\/contact|mailto:)/i);
  const privacy = linkHas(/(حریم خصوصی|privacy)/i);
  const editorial = linkHas(/(سیاست (تحریریه|محتوا)|خط مشی|editorial|our (team|process)|medical review)/i);
  const https = location.protocol === 'https:';
  const OFFICIAL = /(^|\.)(who\.int|nih\.gov|cdc\.gov|medlineplus\.gov|fda\.gov|nhs\.uk|nice\.org\.uk|cochrane\.org|cancer\.gov|behdasht\.gov\.ir)$|\.(gov|edu|ac\.ir|gov\.ir|ac\.uk|gov\.uk|edu\.au|gov\.au)$/;
  const official = OFFICIAL.test(host);
  const trustSeal = !!document.querySelector('a[href*="enamad.ir"],img[src*="enamad"],a[href*="samandehi.ir"],img[src*="samandehi"],a[href*="hon.ch"],img[src*="hon.ch"]');

  // ---------- Is this a health page? ----------
  const HEALTH = /(سلامت|بیماری|درمان|دارو|پزشک|علائم|علایم|تغذیه|رژیم|ویتامین|سرطان|دیابت|فشار خون|قلب|بارداری|کودک|عفونت|واکسن|ورزش|خواب|استرس|افسردگی|اضطراب|کلسترول|چربی|مکمل|health|disease|symptom|treatment|medicine|drug|doctor|diet|vitamin|cancer|diabetes|pregnan|vaccine|therapy)/gi;
  const healthHits = (text.slice(0, 50000).match(HEALTH) || []).length;
  const words = (text.slice(0, 50000).match(/\S+/g) || []).length;

  return {
    host, title: clip(title, 80), https, words, healthHits,
    sources: { schLinks: schLinks.slice(0, 5), schLinkCount, doiCount, refHeading, inlineCite },
    date: { newest, count: dates.length, structured: structured.length > 0 },
    author: { authors: authors.slice(0, 3), reviewers: reviewers.slice(0, 2), expertAuthor, credLd, reviewedText, bylineExpert },
    ads: { adNets: adNets.slice(0, 4), adSlots, sponsored, shopWords, priceCount, affiliate, productLd },
    claims: { hypeHits: hypeHits.slice(0, 6), balanced },
    site: { about, contact, privacy, editorial, official, trustSeal }
  };
}
