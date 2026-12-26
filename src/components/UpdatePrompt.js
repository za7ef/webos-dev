// On launch: compare the latest GitHub release with this version and offer the update. Silent on any failure.
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Linking, Modal, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Txt, Btn } from '../ui';
import { th } from '../theme';
import { APP_VERSION, REPO } from '../config';

const SNOOZE = 'wd.updateSnooze';
const parts = (v) => String(v || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
export function isNewer(tag, cur) {
  const a = parts(tag), b = parts(cur);
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); }
  return false;
}

export default function UpdatePrompt() {
  const [rel, setRel] = useState(null);
  useEffect(() => {
    let ok = true;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    (async () => {
      try {
        const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: ctl.signal });
        if (!r.ok) return;
        const j = await r.json();
        if (!j || !j.tag_name || !isNewer(j.tag_name, APP_VERSION)) return;
        const s = JSON.parse((await AsyncStorage.getItem(SNOOZE)) || 'null');
        if (s && s.tag === j.tag_name && Date.now() - s.at < 864e5) return; // «لاحقًا» hides that version for a day
        if (ok) setRel(j);
      } catch {} finally { clearTimeout(t); }
    })();
    return () => { ok = false; ctl.abort(); };
  }, []);
  if (!rel) return null;
  const later = () => { AsyncStorage.setItem(SNOOZE, JSON.stringify({ tag: rel.tag_name, at: Date.now() })).catch(() => {}); setRel(null); };
  const update = () => { Linking.openURL(rel.html_url).catch(() => {}); setRel(null); };
  const body = String(rel.body || '').replace(/\r/g, '').replace(/<[^>]+>/g, '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim();
  return (
    <Modal transparent animationType="fade" onRequestClose={later}>
      <View style={styles.back}>
        <View style={styles.card}>
          <Txt bold size={20} center>تحديث جديد متوفر</Txt>
          <Txt sub center style={{ marginTop: 4, writingDirection: 'ltr' }}>{rel.tag_name}</Txt>
          <Txt bold size={16} style={{ marginTop: 14 }}>ما الجديد</Txt>
          <ScrollView style={{ maxHeight: 300, marginTop: 8 }}><Txt sub size={14} style={{ lineHeight: 22 }}>{body}</Txt></ScrollView>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <Btn title="لاحقًا" kind="secondary" onPress={later} style={{ flex: 1 }} />
            <Btn title="تحديث" onPress={update} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  card: { width: '100%', maxWidth: 440, backgroundColor: th.bg2, borderRadius: 24, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: th.line },
});
