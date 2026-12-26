// Developer Mode session: remaining time and extend (LG's own session check, using the token on the TV).
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Txt, Btn, Card } from '../ui';
import { th } from '../theme';
import { devModeStatus, devModeExtend, errText } from '../tv';

export default function DevMode({ tv }) {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState('');
  const load = async () => {
    setErr(''); setSt(null);
    try { setSt(await devModeStatus(tv)); } catch (e) { setErr(errText(e)); setSt({}); }
  };
  useEffect(() => { load(); }, []);
  const extend = async () => {
    setBusy(true); setErr(''); setOk('');
    try { await devModeExtend(tv); setOk('انمدّدت الجلسة ✓'); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  if (!tv.hasKey) return <Card><Txt sub style={{ lineHeight: 21 }}>هذا القسم يحتاج Developer Mode. أضف المفتاح من «تعديل التلفزيون».</Txt></Card>;
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 22 }}>
        {st === null ? <ActivityIndicator color={th.accent2} /> : (
          <>
            <Txt sub size={13}>الوقت الباقي لجلسة Developer Mode</Txt>
            <Txt bold size={34} style={{ writingDirection: 'ltr' }}>{st.remaining || '—'}</Txt>
            {st.token === null ? <Txt dim size={12} center>ما لقى رمز الجلسة على التلفزيون.</Txt> : null}
          </>
        )}
      </Card>
      <Txt dim size={12} style={{ lineHeight: 18 }}>الجلسة تنتهي بعد مدة (عادة 50 ساعة) وبعدها ينطفي Developer Mode وتنحذف التطبيقات. التمديد يرجّع العداد من أول.</Txt>
      <Btn title="مدّد الجلسة" icon="timer-outline" busy={busy} onPress={extend} />
      <Btn title="تحديث" icon="refresh" kind="secondary" onPress={load} />
      {ok ? <Card><Txt style={{ color: '#86EFAC' }}>{ok}</Txt></Card> : null}
      {err ? <Card><Txt style={{ color: '#FCA5A5', lineHeight: 21 }}>{err}</Txt></Card> : null}
    </View>
  );
}
