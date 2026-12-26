// Developer apps installed on the TV (needs Developer Mode).
import React, { useEffect, useState } from 'react';
import { View, Image, ActivityIndicator, Alert, ActionSheetIOS } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Txt, Btn, Card } from '../ui';
import { th } from '../theme';
import { listApps, appIcon, launchApp, closeApp, uninstallApp, errText } from '../tv';

function Icon({ tv, app }) {
  const [uri, setUri] = useState(null);
  useEffect(() => { appIcon(tv, app).then(setUri).catch(() => {}); }, [app.id]);
  return uri ? <Image source={{ uri }} style={{ width: 48, height: 48, borderRadius: 12 }} />
    : <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: th.card2, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="cube-outline" size={24} color={th.sub} /></View>;
}

export default function Apps({ tv, refreshKey }) {
  const [apps, setApps] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const load = async () => {
    setErr(''); setApps(null);
    try { setApps(await listApps(tv)); } catch (e) { setErr(errText(e)); setApps([]); }
  };
  useEffect(() => { load(); }, [refreshKey]);

  const act = (a) => ActionSheetIOS.showActionSheetWithOptions(
    { title: a.title, message: `${a.id}${a.version ? '  ·  v' + a.version : ''}`, options: ['تشغيل', 'إغلاق', 'حذف التطبيق', 'إلغاء'], destructiveButtonIndex: 2, cancelButtonIndex: 3 },
    async (i) => {
      if (i === 3) return;
      if (i === 2) {
        Alert.alert(`حذف ${a.title}؟`, 'ينحذف التطبيق من التلفزيون.', [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'حذف', style: 'destructive', onPress: async () => {
            setBusy(a.id);
            try { await uninstallApp(tv, a.id); await load(); } catch (e) { Alert.alert('فشل الحذف', errText(e)); } finally { setBusy(''); }
          } },
        ]);
        return;
      }
      setBusy(a.id);
      try { i === 0 ? await launchApp(tv, a.id) : await closeApp(tv, a.id); } catch (e) { Alert.alert('فشلت العملية', errText(e)); } finally { setBusy(''); }
    });

  if (!tv.hasKey) return <Card><Txt sub style={{ lineHeight: 21 }}>هذا القسم يحتاج Developer Mode. أضف المفتاح من «تعديل التلفزيون».</Txt></Card>;
  return (
    <View style={{ gap: 10 }}>
      {apps === null ? <ActivityIndicator color={th.accent2} style={{ margin: 30 }} /> : null}
      {err ? <Card><Txt style={{ color: '#FCA5A5', lineHeight: 21 }}>{err}</Txt></Card> : null}
      {apps && !apps.length && !err ? <Card><Txt sub center>ما فيه تطبيقات مطوّرين مثبتة.</Txt></Card> : null}
      {(apps || []).map((a) => (
        <Card key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }}>
          <Icon tv={tv} app={a} />
          <View style={{ flex: 1 }}>
            <Txt bold numberOfLines={1}>{a.title}</Txt>
            <Txt dim size={12} numberOfLines={1} style={{ writingDirection: 'ltr', textAlign: 'right' }}>{a.id}{a.version ? ' · ' + a.version : ''}</Txt>
          </View>
          {busy === a.id ? <ActivityIndicator color={th.accent2} /> : <Btn small icon="ellipsis-horizontal" kind="secondary" onPress={() => act(a)} />}
        </Card>
      ))}
      <Btn title="تحديث القائمة" icon="refresh" kind="secondary" onPress={load} />
    </View>
  );
}
