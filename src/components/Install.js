// Install an .ipk: pick a file (or one opened from Files / share sheet), upload it, install it.
import React, { useEffect, useState } from 'react';
import { View, Alert } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Txt, Btn, Card } from '../ui';
import { th } from '../theme';
import { installIpk, fileHash, errText } from '../tv';

const fmt = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

export default function Install({ tv, initialFile, onInstalled }) {
  const [file, setFile] = useState(initialFile ? { uri: initialFile, name: decodeURIComponent(initialFile.split('/').pop()) } : null);
  const [hash, setHash] = useState('');
  const [step, setStep] = useState(null); // { text, p }
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => { setHash(''); if (file) fileHash(file.uri).then(setHash).catch(() => {}); }, [file && file.uri]);

  const pick = async () => {
    setErr(''); setDone(null);
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true }).catch(() => null);
    if (!r || r.canceled || !r.assets || !r.assets[0]) return;
    const a = r.assets[0];
    if (!/\.ipk$/i.test(a.name || '')) Alert.alert('تنبيه', 'الملف ما ينتهي بـ .ipk، تأكد إنه تطبيق webOS.');
    setFile({ uri: a.uri, name: a.name, size: a.size });
  };

  const go = async () => {
    setErr(''); setDone(null);
    try {
      await installIpk(tv, file.uri, (text, p) => setStep({ text, p }));
      setDone(true);
      onInstalled && onInstalled();
    } catch (e) { setErr(errText(e)); } finally { setStep(null); }
  };

  if (!tv.hasKey) return <Card><Txt sub style={{ lineHeight: 21 }}>التثبيت يحتاج Developer Mode. أضف المفتاح من «تعديل التلفزيون».</Txt></Card>;
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 6 }}>
        {file ? (
          <>
            <Txt bold style={{ writingDirection: 'ltr', textAlign: 'right' }}>{file.name}</Txt>
            {file.size ? <Txt sub size={13}>{fmt(file.size)}</Txt> : null}
            {hash ? <Txt dim size={11} style={{ writingDirection: 'ltr', textAlign: 'right' }} selectable>SHA-256: {hash}</Txt> : null}
          </>
        ) : <Txt sub>اختر ملف .ipk من «الملفات»، أو افتح الملف من أي تطبيق واختر webOS Dev من قائمة المشاركة.</Txt>}
      </Card>
      <Btn title={file ? 'اختر ملف ثاني' : 'اختر ملف .ipk'} icon="folder-open-outline" kind="secondary" disabled={!!step} onPress={pick} />
      {file ? <Btn title="ثبّت على التلفزيون" icon="download-outline" busy={!!step} onPress={go} /> : null}
      {step ? (
        <Card style={{ gap: 8 }}>
          <Txt size={14}>{step.text}</Txt>
          {step.p != null ? (
            <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(step.p * 100)}%`, height: 6, backgroundColor: th.accent2 }} />
            </View>
          ) : null}
        </Card>
      ) : null}
      {done ? <Card><Txt style={{ color: '#86EFAC' }}>انثبّت التطبيق ✓ تلقاه في «التطبيقات».</Txt></Card> : null}
      {err ? <Card><Txt style={{ color: '#FCA5A5', lineHeight: 21 }}>{err}</Txt></Card> : null}
    </View>
  );
}
