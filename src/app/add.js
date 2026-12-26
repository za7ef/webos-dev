import React, { useEffect, useState } from 'react';
import { View, ScrollView, Alert, KeyboardAvoidingView } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Header, Txt, Card, Btn, Field, useTopPad } from '../ui';
import { addTV, getTV, updateTV, setKey, errText } from '../tv';
import { ssh } from '../../modules/webos-ssh/src';

const IP_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export default function Add() {
  const router = useRouter();
  const top = useTopPad();
  const { id } = useLocalSearchParams(); // set when editing a saved TV
  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [mac, setMac] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (id) getTV(String(id)).then((tv) => { if (tv) { setName(tv.name); setHost(tv.host); setMac(tv.mac || ''); } });
  }, [id]);

  const validHost = () => {
    const m = IP_RE.exec(host.trim());
    if (!m || m.slice(1).some((n) => Number(n) > 255)) { setErr('اكتب IP التلفزيون صح، مثل 192.168.1.20 (تلقاه في تطبيق Developer Mode أو إعدادات الشبكة).'); return false; }
    return true;
  };

  const save = async (key) => {
    const fields = { name: name.trim() || 'LG TV', host: host.trim(), mac: mac.trim() };
    if (id) {
      await updateTV(String(id), fields);
      if (key) await setKey(String(id), key, pass.trim());
      router.back();
    } else {
      const tv = await addTV({ ...fields, key, pass: pass.trim() });
      router.replace(`/tv/${tv.id}`);
    }
  };

  const fetchKey = async () => {
    setErr('');
    if (!validHost()) return;
    setBusy('fetch');
    try {
      const key = await ssh.fetchKey(host.trim(), pass.trim());
      await save(key);
    } catch (e) { setErr(errText(e)); } finally { setBusy(''); }
  };

  const importKey = async () => {
    setErr('');
    if (!validHost()) return;
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (r.canceled || !r.assets || !r.assets[0]) return;
      setBusy('import');
      const key = await FileSystem.readAsStringAsync(r.assets[0].uri);
      FileSystem.deleteAsync(r.assets[0].uri, { idempotent: true }).catch(() => {});
      await ssh.keyFingerprint(key, pass.trim()); // validates key + passphrase
      await save(key);
    } catch (e) { setErr(errText(e)); } finally { setBusy(''); }
  };

  const remoteOnly = async () => {
    setErr('');
    if (!validHost()) return;
    await save(null);
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: top, padding: 16, paddingBottom: 60 }}>
        <Card>
          <Field label="اسم التلفزيون" value={name} onChangeText={setName} placeholder="تلفزيون الصالة" />
          <Field label="IP التلفزيون" value={host} onChangeText={setHost} placeholder="192.168.1.20" keyboardType="numbers-and-punctuation" style={{ textAlign: 'left', writingDirection: 'ltr' }} />
          <Field label="عنوان MAC (اختياري، للتشغيل عن بعد)" value={mac} onChangeText={setMac} placeholder="A1:B2:C3:D4:E5:F6"
            hint="ينحفظ تلقائي أول ما يتصل الريموت. تلقاه بعد في الإعدادات ← الشبكة." style={{ textAlign: 'left', writingDirection: 'ltr' }} />
        </Card>

        <Txt bold size={16} style={{ marginTop: 18, marginBottom: 8 }}>Developer Mode (لتثبيت التطبيقات)</Txt>
        <Card>
          <Txt sub size={13} style={{ marginBottom: 10, lineHeight: 20 }}>
            افتح تطبيق Developer Mode على التلفزيون، شغّل «Dev Mode Status» و«Key Server»، وانسخ الـ Passphrase اللي يطلع (6 خانات).
          </Txt>
          <Field label="Passphrase" value={pass} onChangeText={setPass} placeholder="A1B2C3" autoCapitalize="characters" style={{ textAlign: 'left', writingDirection: 'ltr' }} />
          <Btn title="جيب المفتاح من التلفزيون" icon="key" busy={busy === 'fetch'} disabled={!!busy && busy !== 'fetch'} onPress={fetchKey} />
          <Btn title="استورد ملف مفتاح" icon="document-outline" kind="secondary" busy={busy === 'import'} disabled={!!busy && busy !== 'import'} onPress={importKey} style={{ marginTop: 10 }} />
        </Card>

        {err ? <Card style={{ marginTop: 14, borderColor: 'rgba(239,68,68,0.4)' }}><Txt style={{ color: '#FCA5A5', lineHeight: 21 }}>{err}</Txt></Card> : null}

        <Btn title={id ? 'حفظ' : 'ريموت بس (بدون Developer Mode)'} icon={id ? 'checkmark' : 'game-controller-outline'} kind="secondary" disabled={!!busy} onPress={remoteOnly} style={{ marginTop: 18 }} />
      </ScrollView>
      <Header title={id ? 'تعديل التلفزيون' : 'أضف تلفزيون'} back />
    </KeyboardAvoidingView>
  );
}
