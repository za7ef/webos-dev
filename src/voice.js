// Voice commands: spoken text -> one remote action. Plain rules, no AI, nothing leaves the phone
// except what iOS speech recognition does (on-device when the language supports it).

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[\u064B-\u0652\u0640]/g, '') // tashkeel + tatweel
    .replace(/[.,!?؟،]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

const NUM_WORDS = {
  صفر: 0, zero: 0, واحد: 1, one: 1, اثنين: 2, اثنان: 2, ثنين: 2, two: 2, ثلاث: 3, ثلاثه: 3, three: 3, اربع: 4, اربعه: 4, four: 4,
  خمس: 5, خمسه: 5, five: 5, ست: 6, سته: 6, six: 6, سبع: 7, سبعه: 7, seven: 7, ثمان: 8, ثمانيه: 8, ثمنيه: 8, eight: 8, تسع: 9, تسعه: 9, nine: 9,
  عشر: 10, عشره: 10, ten: 10, عشرين: 20, twenty: 20, ثلاثين: 30, thirty: 30, اربعين: 40, forty: 40, خمسين: 50, fifty: 50,
  ستين: 60, sixty: 60, سبعين: 70, seventy: 70, ثمانين: 80, eighty: 80, تسعين: 90, ninety: 90, ميه: 100, مايه: 100, hundred: 100,
};
// "خمسه وعشرين" / "twenty five" / "25"
export function numberIn(t) {
  const m = t.match(/\d+/);
  if (m) return Number(m[0]);
  let sum = 0, found = false;
  for (const w of t.split(' ')) {
    const k = w.replace(/^و/, '');
    if (k in NUM_WORDS) { sum += NUM_WORDS[k]; found = true; }
  }
  return found ? sum : null;
}

const has = (t, words) => words.some((w) => t.includes(w));

// Spoken names -> words to look for in the TV's app titles / ids.
const APP_ALIASES = [
  [['يوتيوب', 'يوتوب', 'youtube'], ['youtube']],
  [['نتفلكس', 'نتفليكس', 'netflix'], ['netflix']],
  [['سهره', 'sahra'], ['sahra', 'سهرة']],
  [['شاهد', 'shahid'], ['shahid', 'شاهد']],
  [['برايم', 'امازون', 'prime video', 'amazon'], ['prime', 'amazon']],
  [['ديزني', 'disney'], ['disney']],
  [['المتصفح', 'متصفح', 'browser'], ['browser', 'web']],
  [['الاعدادات', 'اعدادات', 'settings'], ['settings']],
  [['المتجر', 'متجر', 'store'], ['content store', 'lg content', 'store']],
  [['سبوتيفاي', 'spotify'], ['spotify']],
  [['تيك توك', 'تيكتوك', 'tiktok'], ['tiktok']],
  [['انغامي', 'anghami'], ['anghami']],
  [['osn'], ['osn']],
  [['يانغو', 'yango'], ['yango']],
];

export function findApp(t, apps) {
  if (!apps || !apps.length) return null;
  const list = apps.map((a) => ({ a, k: norm(`${a.title} ${a.id}`) }));
  for (const [said, keys] of APP_ALIASES) {
    if (has(t, said)) {
      const hit = list.find((x) => keys.some((k) => x.k.includes(norm(k))));
      if (hit) return hit.a;
    }
  }
  // Direct title match: longest title contained in the sentence.
  const direct = list.filter((x) => norm(x.a.title).length > 2 && t.includes(norm(x.a.title)))
    .sort((p, q) => q.a.title.length - p.a.title.length)[0];
  return direct ? direct.a : null;
}

const OPEN = ['افتح', 'شغل', 'شغلي', 'ودني', 'روح', 'open', 'launch', 'start', 'go to'];

// Returns { label, run: async (ctx) => {} } or null. ctx = { tv, req, button, apps(), typeText }
export function parse(raw, apps) {
  const t = norm(raw);
  if (!t) return null;

  // Search on YouTube: "ابحث عن X في يوتيوب" / "search X on youtube"
  const SA = { youtube: 'يوتيوب|يوتوب|youtube', netflix: 'نتفلكس|نتفليكس|netflix' };
  for (const [key, names] of Object.entries(SA)) {
    const m1 = t.match(new RegExp(`(?:ابحث|دور|search(?: for)?)\\s+(?:عن\\s+|علي\\s+)?(.+?)\\s+(?:في|على|بال|on|in)\\s*(?:ال)?(?:${names})$`))
      || t.match(new RegExp(`(?:${names})\\s+(?:ابحث|دور|search(?: for)?)\\s+(?:عن\\s+)?(.+)$`));
    if (m1) {
      const q = m1[1].trim();
      return { label: `بحث في ${key === 'youtube' ? 'يوتيوب' : 'نتفلكس'}: ${q}`, run: (c) => c.search(key, q) };
    }
  }
  let m;

  if (has(t, ['اطفي', 'طفي', 'سكر التلفزيون', 'قفل التلفزيون', 'turn off', 'power off', 'switch off'])) {
    return { label: 'إطفاء التلفزيون', run: (c) => c.req('ssap://system/turnOff') };
  }
  if (has(t, ['الغ الكتم', 'شيل الكتم', 'رجع الصوت', 'unmute'])) {
    return { label: 'إلغاء الكتم', run: (c) => c.req('ssap://audio/setMute', { mute: false }) };
  }
  if (has(t, ['كتم', 'اكتم', 'mute', 'سكت'])) {
    return { label: 'كتم الصوت', run: (c) => c.req('ssap://audio/setMute', { mute: true }) };
  }
  if (has(t, ['صوت', 'الصوت', 'volume'])) {
    const n = numberIn(t);
    if (has(t, ['ارفع', 'زيد', 'up', 'louder', 'increase'])) {
      const k = n && n <= 20 ? n : 1;
      return { label: `رفع الصوت${k > 1 ? ` ${k}` : ''}`, run: async (c) => { for (let i = 0; i < k; i++) await c.req('ssap://audio/volumeUp'); } };
    }
    if (has(t, ['نزل', 'وطي', 'خفض', 'قلل', 'down', 'lower', 'decrease', 'quieter'])) {
      const k = n && n <= 20 ? n : 1;
      return { label: `خفض الصوت${k > 1 ? ` ${k}` : ''}`, run: async (c) => { for (let i = 0; i < k; i++) await c.req('ssap://audio/volumeDown'); } };
    }
    if (n != null && n <= 100) return { label: `الصوت على ${n}`, run: (c) => c.req('ssap://audio/setVolume', { volume: n }) };
  }
  if (has(t, ['ارفع', 'louder'])) return { label: 'رفع الصوت', run: (c) => c.req('ssap://audio/volumeUp') };
  if (has(t, ['وطي', 'quieter'])) return { label: 'خفض الصوت', run: (c) => c.req('ssap://audio/volumeDown') };

  if (has(t, ['القناه اللي بعدها', 'القناه التاليه', 'قناه بعدها', 'channel up', 'next channel'])) {
    return { label: 'القناة التالية', run: (c) => c.req('ssap://tv/channelUp') };
  }
  if (has(t, ['القناه اللي قبلها', 'القناه السابقه', 'قناه قبلها', 'channel down', 'previous channel'])) {
    return { label: 'القناة السابقة', run: (c) => c.req('ssap://tv/channelDown') };
  }
  if (has(t, ['وقف مؤقت', 'وقف', 'اوقف', 'pause', 'stop'])) return { label: 'إيقاف مؤقت', run: (c) => c.req('ssap://media.controls/pause') };
  if (has(t, ['كمل', 'استمر', 'play', 'resume']) || t === 'شغل') return { label: 'تشغيل', run: (c) => c.req('ssap://media.controls/play') };
  if (has(t, ['قدم', 'forward'])) return { label: 'تقديم', run: (c) => c.req('ssap://media.controls/fastForward') };
  if (has(t, ['رجع لورا', 'rewind'])) return { label: 'ترجيع', run: (c) => c.req('ssap://media.controls/rewind') };

  if (has(t, ['الرييسيه', 'رييسيه', 'الهوم', 'هوم', 'home'])) return { label: 'الرئيسية', run: (c) => c.button('HOME') };
  if (has(t, ['رجوع', 'ارجع', 'back', 'go back'])) return { label: 'رجوع', run: (c) => c.button('BACK') };

  m = t.match(/(?:hdmi|اتش دي ام اي|اج دي ام اي)\s*(\d)?/);
  if (m || has(t, ['المدخل', 'مدخل', 'غير المدخل', 'input', 'source'])) {
    const n = (m && m[1]) || numberIn(t);
    return { label: n ? `المدخل HDMI ${n}` : 'المدخل التالي', run: (c) => c.switchInput(n) };
  }

  const app = findApp(t, apps);
  if (app && (has(t, OPEN) || norm(app.title) === t || APP_ALIASES.some(([s]) => s.includes(t)))) {
    return { label: `فتح ${app.title}`, run: (c) => c.req('ssap://system.launcher/launch', { id: app.id }) };
  }
  if (app) return { label: `فتح ${app.title}`, run: (c) => c.req('ssap://system.launcher/launch', { id: app.id }) };
  return null;
}
