// Hold-to-talk voice commands for the remote. iOS speech recognition (on-device when available).
import React, { useRef, useState } from 'react';
import { View, Pressable, Alert, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Txt, Card, tap } from '../ui';
import { th } from '../theme';
import { rc, errText, appSearch } from '../tv';
import { parse } from '../voice';

export default function Voice({ tv }) {
  const [lang, setLang] = useState('ar-SA');
  const [q, setQ] = useState('');
  const [dictate, setDictate] = useState(false); // «إدخال صوتي»: speech goes straight into the TV's text field
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [did, setDid] = useState('');
  const apps = useRef(null);
  const text = useRef('');
  const handled = useRef(true);

  const loadApps = async () => {
    if (apps.current) return apps.current;
    try {
      const r = await rc.req(tv, 'ssap://com.webos.applicationManager/listLaunchPoints');
      apps.current = (r.launchPoints || []).map((a) => ({ id: a.id, title: a.title }));
    } catch { apps.current = []; }
    return apps.current;
  };

  const ctx = {
    req: (uri, p) => rc.req(tv, uri, p),
    button: (name) => rc.button(tv, name),
    switchInput: async (n) => {
      const r = await rc.req(tv, 'ssap://tv/getExternalInputList');
      const list = r.devices || [];
      if (!list.length) throw new Error('ما فيه مداخل.');
      let d = n ? list.find((x) => new RegExp(`HDMI[_ ]?${n}\\b`, 'i').test(`${x.id} ${x.label}`)) : null;
      if (!d) {
        const cur = list.findIndex((x) => x.connected && x.appId && x.appId === r.currentAppId);
        d = list[(cur + 1) % list.length];
      }
      return rc.req(tv, 'ssap://tv/switchInput', { inputId: d.id });
    },
    search: (key, q) => appSearch(tv, key, q),
  };

  const act = async (said) => {
    if (!said) { setDid('✗ ما سمعت شي.'); return; }
    setDid('… جاري التنفيذ');
    if (dictate === 'youtube' || dictate === 'netflix') {
      try { await appSearch(tv, dictate, said); setDid(`✓ انفتح البحث في ${dictate === 'youtube' ? 'يوتيوب' : 'نتفلكس'}: ${said}`); tap('medium'); }
      catch (e) { setDid(`✗ ${errText(e)}`); }
      return;
    }
    if (dictate) {
      try {
        await rc.req(tv, 'ssap://com.webos.service.ime/insertText', { text: said, replace: 0 });
        await rc.req(tv, 'ssap://com.webos.service.ime/sendEnterKey');
        setDid('✓ انكتب في خانة البحث على التلفزيون وانضغط Enter');
        tap('medium');
      } catch (e) { setDid(`✗ ${errText(e)}`); }
      return;
    }
    const cmd = parse(said, await loadApps());
    try {
      if (cmd) { await cmd.run(ctx); setDid(`✓ ${cmd.label}`); tap('medium'); return; }
      // No command: type it into the TV text field (works only when a field is focused on the TV).
      await rc.req(tv, 'ssap://com.webos.service.ime/insertText', { text: said, replace: 0 });
      setDid('✓ انكتب النص في التلفزيون (لو فيه خانة كتابة مفتوحة)');
    } catch (e) { setDid(`✗ ${cmd ? cmd.label + ': ' : ''}${errText(e)}`); }
  };

  // Handlers read the latest act/mode through refs (no stale closure), and the action runs once
  // per press: on "end", or 1.5 s after release if iOS never sends "end".
  const actRef = useRef(null);
  actRef.current = act;
  const finish = () => {
    if (handled.current) return;
    handled.current = true;
    setListening(false);
    actRef.current(text.current.trim());
  };

  useSpeechRecognitionEvent('result', (e) => {
    const t = (e.results && e.results[0] && e.results[0].transcript) || '';
    text.current = t; setHeard(t);
  });
  useSpeechRecognitionEvent('end', () => { setListening(false); finish(); });
  useSpeechRecognitionEvent('error', (e) => {
    setListening(false);
    if (text.current.trim()) { finish(); return; }
    handled.current = true;
    setDid(e.error === 'no-speech' ? '✗ ما سمعت شي.' : `✗ ${e.message || e.error}`);
  });

  const start = async () => {
    const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!p.granted) {
      Alert.alert('الأوامر الصوتية', 'لازم تسمح بالمايك والتعرّف على الكلام من الإعدادات عشان تشتغل.');
      return;
    }
    tap('medium');
    text.current = ''; setHeard(''); setDid(''); handled.current = false;
    loadApps();
    let onDevice = false;
    try { onDevice = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(); } catch {}
    ExpoSpeechRecognitionModule.start({
      lang, interimResults: true, continuous: true, addsPunctuation: false,
      requiresOnDeviceRecognition: onDevice,
      contextualStrings: ['يوتيوب', 'نتفلكس', 'سهرة', 'شاهد', 'HDMI', 'ارفع الصوت', 'نزل الصوت', 'اطفي التلفزيون'],
    });
    setListening(true);
  };
  const stop = () => {
    try { ExpoSpeechRecognitionModule.stop(); } catch {}
    setTimeout(finish, 1500);
  };

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPressIn={start} onPressOut={stop}
          style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: listening ? th.accent : th.bg2 }}>
          <Ionicons name={listening ? 'mic' : 'mic-outline'} size={30} color={th.text} />
        </Pressable>
        <View style={{ flex: 1, gap: 4 }}>
          <Txt style={{ fontWeight: '700' }}>{listening ? 'أسمعك… اترك الزر لما تخلص' : 'اضغط مطوّل وتكلم'}</Txt>
          <Txt sub style={{ fontSize: 13 }}>{dictate === 'youtube' || dictate === 'netflix'
            ? 'قول اللي تبي تدوّر عليه، وينفتح التطبيق على صفحة البحث.'
            : dictate
            ? 'افتح خانة البحث في التطبيق على التلفزيون، وكلامك ينكتب فيها مباشرة.'
            : 'مثال: «ارفع الصوت»، «افتح يوتيوب»، «ابحث عن ناروتو في يوتيوب»'}</Txt>
        </View>
        <Pressable onPress={() => { tap(); setLang(lang === 'ar-SA' ? 'en-US' : 'ar-SA'); }}
          style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: th.bg2 }}>
          <Txt style={{ fontWeight: '700' }}>{lang === 'ar-SA' ? 'ع' : 'EN'}</Txt>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[[false, 'أوامر'], [true, 'كتابة بالصوت'], ['youtube', 'بحث يوتيوب']].map(([v, l]) => (
          <Pressable key={l} onPress={() => { tap(); setDictate(v); setDid(''); }}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: dictate === v ? th.card2 : th.bg2, borderWidth: dictate === v ? 1 : 0, borderColor: th.accent }}>
            <Txt style={{ fontWeight: dictate === v ? '700' : '400' }}>{l}</Txt>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={q} onChangeText={setQ} placeholder="اكتب اللي تبي تدوّر عليه" placeholderTextColor={th.dim} returnKeyType="search"
          onSubmitEditing={() => q.trim() && appSearch(tv, 'youtube', q.trim()).then(() => setDid(`✓ بحث في يوتيوب: ${q.trim()}`), (e) => setDid(`✗ ${errText(e)}`))}
          style={{ flex: 1, backgroundColor: th.bg2, color: th.text, borderRadius: 10, padding: 10, textAlign: 'right' }} />
        {[['youtube', 'يوتيوب'], ['netflix', 'نتفلكس']].map(([k, l]) => (
          <Pressable key={k} disabled={!q.trim()} onPress={() => { tap(); appSearch(tv, k, q.trim()).then(() => setDid(`✓ بحث في ${l}: ${q.trim()}`), (e) => setDid(`✗ ${errText(e)}`)); }}
            style={{ paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10, backgroundColor: th.card2, opacity: q.trim() ? 1 : 0.5 }}>
            <Txt style={{ fontWeight: '700', fontSize: 13 }}>{l}</Txt>
          </Pressable>
        ))}
      </View>
      {heard ? <Txt selectable>«{heard}»</Txt> : null}
      {did ? <Txt selectable style={{ color: did.startsWith('✗') ? '#FCA5A5' : '#86EFAC' }}>{did}</Txt> : null}
    </Card>
  );
}
