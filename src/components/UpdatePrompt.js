// Update check: on launch (and from «حول التطبيق») compare the latest GitHub release with this version.
// Android downloads the APK and opens the system installer; iPhone opens the release page (SideStore installs the IPA).
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Linking, Modal, StyleSheet, Platform, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LegacyFS from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Txt, Btn } from '../ui';
import { th } from '../theme';
import { APP_VERSION, REPO } from '../config';

const AND = Platform.OS === 'android';
const PKG = 'io.github.za7ef.webosdev';
const SNOOZE = 'wd.updateSnooze';
const parts = (v) => String(v || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
export function isNewer(tag, cur) {
  const a = parts(tag), b = parts(cur);
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); }
  return false;
}

async function latest() {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

let trigger = null;
// Manual check from «حول التطبيق»: always answers (new version, up to date, or no connection).
export async function checkForUpdate() {
  try {
    const j = await latest();
    if (j && j.tag_name && isNewer(j.tag_name, APP_VERSION)) { trigger && trigger(j); return; }
    Alert.alert('أنت على آخر إصدار', `الإصدار ${APP_VERSION}`);
  } catch { Alert.alert('ما قدرنا نتحقق', 'تأكد من الإنترنت وجرّب مرة ثانية.'); }
}

// Android: APK into the cache, then the installer via Expo's FileProvider (content:// + read grant).
const FLAG_GRANT_READ_URI_PERMISSION = 1;
const FLAG_ACTIVITY_NEW_TASK = 0x10000000;
async function openInstaller(fileUri) {
  const uri = await LegacyFS.getContentUriAsync(fileUri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: uri, type: 'application/vnd.android.package-archive', flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
  });
}

export default function UpdatePrompt() {
  const [rel, setRel] = useState(null);
  const [dl, setDl] = useState(null); // Android: null | { p } | { file } | { err, file? }
  useEffect(() => {
    let ok = true;
    trigger = (j) => { setDl(null); setRel(j); };
    (async () => {
      try {
        const j = await latest();
        if (!j || !j.tag_name || !isNewer(j.tag_name, APP_VERSION)) return;
        const s = JSON.parse((await AsyncStorage.getItem(SNOOZE)) || 'null');
        if (s && s.tag === j.tag_name && Date.now() - s.at < 864e5) return; // «بعدين» hides that version for a day
        if (ok) setRel(j);
      } catch {}
    })();
    return () => { ok = false; trigger = null; };
  }, []);
  if (!rel) return null;

  const later = () => { AsyncStorage.setItem(SNOOZE, JSON.stringify({ tag: rel.tag_name, at: Date.now() })).catch(() => {}); setRel(null); };
  const apk = (rel.assets || []).find((a) => /\.apk$/i.test(a.name || ''));
  const runInstaller = async (file) => {
    try { await openInstaller(file); }
    catch { // most likely "install unknown apps" isn't allowed for us yet
      try {
        await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', { data: `package:${PKG}` });
        await openInstaller(file);
      } catch { setDl({ file, err: true }); }
    }
  };
  const androidUpdate = async () => {
    if (dl && dl.p != null) return;
    if (dl && dl.file) { runInstaller(dl.file); return; }
    try {
      const file = LegacyFS.cacheDirectory + (apk.name || 'webOS-Dev.apk').replace(/[^\w.-]/g, '_');
      await LegacyFS.deleteAsync(file, { idempotent: true }).catch(() => {});
      setDl({ p: 0 });
      const task = LegacyFS.createDownloadResumable(apk.browser_download_url, file, {}, (e) => {
        const tot = e.totalBytesExpectedToWrite || apk.size || 0;
        if (tot > 0) setDl({ p: Math.min(1, e.totalBytesWritten / tot) });
      });
      const r = await task.downloadAsync();
      if (!r || (r.status && r.status >= 400)) throw new Error('download');
      setDl({ file });
      await runInstaller(file);
    } catch { setDl({ err: true }); }
  };
  const update = () => {
    if (AND && apk) { androidUpdate(); return; }
    Linking.openURL(rel.html_url).catch(() => {});
    setRel(null);
  };
  const body = String(rel.body || '').replace(/\r/g, '').replace(/<[^>]+>/g, '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim();
  const busy = dl && dl.p != null;
  const label = busy ? `جاري التحميل ${Math.round(dl.p * 100)}٪` : dl && dl.file && !dl.err ? 'ثبّت' : dl && dl.err ? 'جرّب مرة ثانية' : 'حدّث الحين';
  return (
    <Modal transparent animationType="fade" onRequestClose={later}>
      <View style={styles.back}>
        <View style={styles.card}>
          <Txt bold size={20} center>فيه تحديث جديد</Txt>
          <Txt sub center style={{ marginTop: 4, writingDirection: 'ltr' }}>{`${APP_VERSION} → ${String(rel.tag_name).replace(/^v/, '')}`}</Txt>
          <Txt bold size={16} style={{ marginTop: 14 }}>وش الجديد</Txt>
          <ScrollView style={{ maxHeight: 300, marginTop: 8 }}><Txt sub size={14} style={{ lineHeight: 22 }}>{body}</Txt></ScrollView>
          {AND && dl && dl.err ? <Txt size={13} style={{ color: '#FCA5A5', marginTop: 10 }}>ما كمل التحديث. لو طلب منك، اسمح للتطبيق «بتثبيت التطبيقات غير المعروفة» ثم جرّب مرة ثانية.</Txt> : null}
          {!AND ? <Txt dim size={12} style={{ marginTop: 10 }}>بيفتح صفحة الإصدار، نزّل ملف IPA وثبّته من SideStore.</Txt> : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <Btn title="بعدين" kind="secondary" onPress={later} style={{ flex: 1 }} disabled={busy} />
            <Btn title={label} onPress={update} style={{ flex: 1 }} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  card: { width: '100%', maxWidth: 440, backgroundColor: th.bg2, borderRadius: 24, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: th.line, direction: 'rtl' },
});
