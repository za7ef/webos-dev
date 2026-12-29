// Saved TVs and every operation on them. Keys and passphrases live only in the iOS Keychain (SecureStore).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { ssh, remote, errCode } from '../modules/webos-ssh/src';

const LIST = 'wd.tvs.v1';
const kKey = (id) => `wd.key.${id}`;   // { key, pass }
const kCk = (id) => `wd.ck.${id}`;     // SSAP client-key

export async function listTVs() {
  try { return JSON.parse((await AsyncStorage.getItem(LIST)) || '[]'); } catch { return []; }
}
async function saveList(l) { await AsyncStorage.setItem(LIST, JSON.stringify(l)); }
export async function getTV(id) { return (await listTVs()).find((t) => t.id === id) || null; }
export async function updateTV(id, patch) {
  const l = await listTVs();
  const i = l.findIndex((t) => t.id === id);
  if (i < 0) return null;
  l[i] = { ...l[i], ...patch };
  await saveList(l);
  return l[i];
}
export async function addTV({ name, host, port, mac, key, pass }) {
  const id = 'tv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const tv = { id, name: name || 'LG TV', host: host.trim(), port: Number(port) || 9922, mac: (mac || '').trim(), hostFP: '', hasKey: !!key };
  if (key) await SecureStore.setItemAsync(kKey(id), JSON.stringify({ key, pass: pass || '' }));
  await saveList([...(await listTVs()), tv]);
  return tv;
}
export async function setKey(id, key, pass) {
  await SecureStore.setItemAsync(kKey(id), JSON.stringify({ key, pass: pass || '' }));
  return updateTV(id, { hasKey: true, hostFP: '' });
}
export async function removeTV(id) {
  await ssh.disconnect(id).catch(() => {});
  await remote.disconnect(id).catch(() => {});
  await SecureStore.deleteItemAsync(kKey(id)).catch(() => {});
  await SecureStore.deleteItemAsync(kCk(id)).catch(() => {});
  await saveList((await listTVs()).filter((t) => t.id !== id));
}

// Friendly Arabic text for engine error codes.
export function errText(e) {
  const c = errCode(e);
  const m = {
    ENGINE_MISSING: 'محرك الاتصال غير موجود في هذي النسخة.',
    PASSPHRASE_REQUIRED: 'اكتب الـ Passphrase اللي يطلع في تطبيق Developer Mode على التلفزيون.',
    BAD_PASSPHRASE: 'الـ Passphrase غلط. انسخه زي ما هو من التلفزيون (حروف كبيرة).',
    BAD_KEY: 'ملف المفتاح غير صالح.',
    KEY_SERVER_UNREACHABLE: 'ما وصل للتلفزيون على المنفذ 9991. تأكد إن «Key Server» شغال في تطبيق Developer Mode وإن الجوال والتلفزيون على نفس الشبكة.',
    KEY_NOT_FOUND: 'التلفزيون رد بس بدون مفتاح. شغّل «Key Server» من جديد.',
    CONNECT_FAILED: 'ما قدر يتصل بالتلفزيون على المنفذ 9922. تأكد إن Developer Mode شغال والـ IP صحيح.',
    AUTH_FAILED: 'التلفزيون رفض المفتاح. غالبًا انعاد تفعيل Developer Mode؛ جيب المفتاح من جديد.',
    HOSTKEY_CHANGED: 'بصمة التلفزيون تغيّرت عن آخر مرة. لو أنت أعدت تفعيل Developer Mode جيب المفتاح من جديد، غير كذا لا تكمل.',
    NOT_CONNECTED: 'غير متصل بالتلفزيون.',
    TIMEOUT: 'التلفزيون ما رد في الوقت المحدد.',
    UPLOAD_FAILED: 'فشل رفع الملف للتلفزيون.',
    LUNA_FAILED: 'التلفزيون رفض العملية.',
    LUNA_CLOSED: 'انقطع الاتصال قبل ما يرد التلفزيون.',
    REMOTE_UNREACHABLE: 'ما وصل للتلفزيون على المنفذ 3001/3000. تأكد إن التلفزيون شغال وعلى نفس الشبكة.',
    REMOTE_NOT_CONNECTED: 'الريموت غير متصل.',
    REMOTE_CLOSED: 'انقطع اتصال الريموت.',
    REMOTE_ERROR: 'التلفزيون رفض الأمر.',
    PAIRING_REJECTED: 'التلفزيون رفض الاقتران. جرّب «الاقتران بالرمز (PIN)».',
    PIN_NOT_EXPECTED: 'التلفزيون ما طلب رمز. اضغط «الاقتران بالرمز» من جديد.',
    PAIRING_TIMEOUT: 'ما انقبل الاقتران. اضغط «قبول» على التلفزيون أول ما تطلع الرسالة.',
    POINTER_UNAVAILABLE: 'الماوس غير متاح في هذا التلفزيون.',
    BAD_MAC: 'عنوان MAC غير صحيح. مثال: A1:B2:C3:D4:E5:F6',
    WAKE_FAILED: 'ما قدر يرسل أمر التشغيل.',
  }[c];
  const raw = String((e && e.message) || e || '');
  // Remote and luna errors keep the TV's own text under the friendly line (useful in screenshots).
  const detail = /^(LUNA_|REMOTE_|PAIRING_|POINTER_|UPLOAD|SFTP|CONNECT|TIMEOUT|ERROR)/.test(c) || /\[/.test(raw) ? raw.replace(/^[A-Z_]+:\s*/, '').slice(0, 500) : '';
  return m ? (detail ? `${m}\n\n${detail}` : m) : raw.slice(0, 500);
}

// ---------- SSH (Developer Mode) ----------
export async function connectSSH(tv) {
  if (ssh.isConnected(tv.id)) return;
  const raw = await SecureStore.getItemAsync(kKey(tv.id));
  if (!raw) throw new Error('BAD_KEY: no key');
  const { key, pass } = JSON.parse(raw);
  const fp = await ssh.connect(tv.id, tv.host, tv.port, key, pass, tv.hostFP);
  if (!tv.hostFP && fp) await updateTV(tv.id, { hostFP: fp });
}

const unknown = (e) => /Unknown method/i.test(String(e && e.message));

export async function listApps(tv) {
  await connectSSH(tv);
  let r = await ssh.luna(tv.id, 'luna://com.webos.applicationManager/dev/listApps', {});
  if (r.returnValue === false && /Unknown method/i.test(r.errorText || '')) r = await ssh.luna(tv.id, 'luna://com.webos.applicationManager/listApps', {});
  if (r.returnValue === false) throw new Error('LUNA_FAILED: ' + (r.errorText || JSON.stringify(r)));
  return (r.apps || []).map((a) => ({ id: a.id, title: a.title || a.id, version: a.version, folderPath: a.folderPath, icon: a.icon }));
}

const iconCache = {};
export async function appIcon(tv, app) {
  if (!app.folderPath || !app.icon) return null;
  const p = /^\//.test(app.icon) ? app.icon : `${app.folderPath}/${app.icon}`;
  if (iconCache[p]) return iconCache[p];
  const b64 = await ssh.readFileBase64(tv.id, p, 256 * 1024);
  iconCache[p] = `data:image/png;base64,${b64}`;
  return iconCache[p];
}

export async function launchApp(tv, id) {
  await connectSSH(tv);
  const r = await ssh.luna(tv.id, 'luna://com.webos.applicationManager/launch', { id });
  if (r.returnValue === false) throw new Error('LUNA_FAILED: ' + (r.errorText || ''));
}
export async function closeApp(tv, id) {
  await connectSSH(tv);
  const r = await ssh.luna(tv.id, 'luna://com.webos.applicationManager/closeByAppId', { id });
  if (r.returnValue === false) throw new Error('LUNA_FAILED: ' + (r.errorText || ''));
}
export async function uninstallApp(tv, id) {
  await connectSSH(tv);
  await ssh.lunaWait(tv.id, 'luna://com.webos.appInstallService/dev/remove', { id, subscribe: true }, 'removed', 300);
}

const localPath = (uri) => decodeURIComponent(String(uri).replace(/^file:\/\//, ''));

// Upload + install. onStep(text, fraction|null) reports progress.
// Wraps a step so a failure says which step broke (shown under the error in the UI).
const step = async (name, fn) => {
  try { return await fn(); } catch (e) {
    const m = String((e && e.message) || e);
    const code = (m.match(/^[A-Z_]+/) || ['ERROR'])[0];
    const err = new Error(`${code}: [${name}] ${m.replace(/^[A-Z_]+:\s*/, '')}`);
    throw err;
  }
};

export async function installIpk(tv, uri, onStep) {
  await step('الاتصال SSH', () => connectSSH(tv));
  const remotePath = `/media/developer/temp/webosdev_${Date.now().toString(36)}.ipk`;
  await step('تجهيز المجلد', () => ssh.exec(tv.id, 'mkdir -p /media/developer/temp', 15));
  let timer = setInterval(() => {
    const p = ssh.putProgress(tv.id).split('/').map(Number);
    if (p.length === 2 && p[1] > 0) onStep && onStep('جاري رفع الملف للتلفزيون…', p[0] / p[1]);
  }, 300);
  try {
    onStep && onStep('جاري رفع الملف للتلفزيون…', 0);
    await step('رفع الملف', () => ssh.put(tv.id, localPath(uri), remotePath));
  } finally { clearInterval(timer); }
  onStep && onStep('جاري التثبيت على التلفزيون…', null);
  timer = setInterval(() => {
    try {
      const s = JSON.parse(ssh.lunaStatus(tv.id) || '{}');
      const st = s.details && s.details.state;
      if (st) onStep && onStep(`جاري التثبيت… (${st})`, null);
    } catch {}
  }, 500);
  try {
    const r = await step('التثبيت (appInstallService)', () => ssh.lunaWait(tv.id, 'luna://com.webos.appInstallService/dev/install', { id: 'com.ares.defaultName', ipkUrl: remotePath, subscribe: true }, 'installed', 900));
    return r;
  } finally {
    clearInterval(timer);
    ssh.exec(tv.id, `rm -f '${remotePath}'`, 15).catch(() => {});
  }
}

export async function fileHash(uri) { return ssh.sha256File(localPath(uri)); }

// ---------- Developer Mode session ----------
export async function devModeToken(tv) {
  await connectSSH(tv);
  const r = await ssh.exec(tv.id, 'cat /var/luna/preferences/devmode_enabled', 10);
  const t = (r.out || '').trim();
  return /^[0-9a-zA-Z]+$/.test(t) ? t : null;
}
async function lge(path, token) {
  const res = await fetch(`https://developer.lge.com/secure/${path}?sessionToken=${encodeURIComponent(token)}`);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
// { remaining: "HH:MM:SS" | null, raw }
export async function devModeStatus(tv) {
  const token = await devModeToken(tv);
  if (!token) return { token: null, remaining: null };
  const j = await lge('CheckDevModeSession.dev', token);
  return { token, remaining: j.result === 'success' ? (j.errorMsg || '') : null, raw: j };
}
export async function devModeExtend(tv) {
  const token = await devModeToken(tv);
  if (!token) throw new Error('ما لقى رمز جلسة Developer Mode على التلفزيون.');
  const j = await lge('ResetDevModeSession.dev', token);
  if (j.result !== 'success') throw new Error(j.errorMsg || JSON.stringify(j));
  return j;
}

// MAC for Wake-on-LAN read over SSH (Developer Mode), when the remote never connected yet.
const MAC_RE = /([0-9a-f]{2}(?::[0-9a-f]{2}){5})/i;
export async function fetchMacSSH(tv) {
  await connectSSH(tv);
  const r = await ssh.exec(tv.id, 'for i in wlan0 eth0; do cat /sys/class/net/$i/address 2>/dev/null; done; ip link 2>/dev/null; ifconfig 2>/dev/null', 15);
  const macs = ((r.out || '').match(new RegExp(MAC_RE.source, 'gi')) || []).filter((m) => !/^(00:){5}00$|^ff(:ff){5}$/i.test(m));
  const mac = macs[0] ? macs[0].toUpperCase() : '';
  if (mac) await updateTV(tv.id, { mac });
  return mac;
}

// ---------- Remote (SSAP, no Developer Mode) ----------
export async function connectRemote(tv, onPrompt, pairingType = 'PROMPT') {
  if (remote.connected(tv.id)) return;
  const ck = await SecureStore.getItemAsync(kCk(tv.id));
  if (!ck && onPrompt) onPrompt();
  try {
    const key = await remote.connect(tv.id, tv.host, ck || '', pairingType, 90);
    if (key && key !== ck) await SecureStore.setItemAsync(kCk(tv.id), key);
  } catch (e) {
    // A stale client-key (TV reset): forget it so the next try shows the pairing prompt.
    if (ck && /REMOTE_ERROR|PAIRING_REJECTED/.test(String(e.message))) await SecureStore.deleteItemAsync(kCk(tv.id)).catch(() => {});
    throw e;
  }
  // Save the TV's MAC for Wake-on-LAN when it isn't known yet.
  if (!tv.mac) {
    remote.request(tv.id, 'ssap://com.webos.service.connectionmanager/getinfo', {}).then((r) => {
      const mac = (r.wifiInfo && r.wifiInfo.macAddress) || (r.wiredInfo && r.wiredInfo.macAddress);
      if (mac) updateTV(tv.id, { mac });
    }).catch(() => {});
  }
}

// Search inside apps that draw their own keyboard (IME typing can't reach them): open the app
// straight on its search page with the query.
// YouTube: params.contentTarget is read as a youtube.com/tv route (webosbrew/youtube-webos, lgtv remotes).
// Netflix: DIAL-style contentId "m=<url>&source_type=4" (community recipe, not official).
export const SEARCH_APPS = {
  youtube: { name: 'يوتيوب', match: /youtube/i, fallbackId: 'youtube.leanback.v4',
    // The leanback app reads q (and v/list/t) from the query string of youtube.com/tv, not a #/search route.
    // contentId and params.contentTarget are two firmware generations of the same field: send both.
    payload: (id, q) => { const u = `https://www.youtube.com/tv?q=${encodeURIComponent(q)}`; return { id, contentId: u, params: { contentTarget: u } }; } },
  netflix: { name: 'نتفلكس', match: /netflix/i, fallbackId: 'netflix',
    payload: (id, q) => ({ id, contentId: `m=${encodeURIComponent(`https://www.netflix.com/search?q=${encodeURIComponent(q)}`)}&source_type=4` }) },
};
export async function appSearch(tv, key, q) {
  const a = SEARCH_APPS[key];
  let id = a.fallbackId;
  try {
    const r = await rc.req(tv, 'ssap://com.webos.applicationManager/listLaunchPoints');
    const hit = (r.launchPoints || []).find((x) => a.match.test(`${x.id} ${x.title}`));
    if (hit) id = hit.id;
  } catch {}
  return rc.req(tv, 'ssap://system.launcher/launch', a.payload(id, q));
}

export const rc = {
  req: async (tv, uri, payload) => {
    const r = await remote.request(tv.id, uri, payload || {});
    if (r && r.returnValue === false) throw new Error('REMOTE_ERROR: ' + (r.errorText || ''));
    return r;
  },
  button: (tv, name) => remote.pointer(tv.id, `type:button\nname:${name}\n\n`),
  move: (tv, dx, dy, down) => remote.pointer(tv.id, `type:move\ndx:${dx}\ndy:${dy}\ndown:${down ? 1 : 0}\n\n`),
  click: (tv) => remote.pointer(tv.id, 'type:click\n\n'),
  scroll: (tv, dx, dy) => remote.pointer(tv.id, `type:scroll\ndx:${dx}\ndy:${dy}\n\n`),
  wake: (tv) => remote.wake(tv.mac, tv.host),
  sendPin: (tv, pin) => remote.sendPin(tv.id, pin),
};
