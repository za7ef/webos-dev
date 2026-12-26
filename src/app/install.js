// Opened with a .ipk from Files / the share sheet: choose the TV, then the install tab opens with the file.
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Header, Txt, Card, Btn, useTopPad, tap } from '../ui';
import { th } from '../theme';
import { listTVs } from '../tv';

export default function InstallPick() {
  const { file } = useLocalSearchParams();
  const router = useRouter();
  const top = useTopPad();
  const [tvs, setTvs] = useState(null);
  useEffect(() => {
    listTVs().then((l) => {
      const dev = l.filter((t) => t.hasKey);
      if (dev.length === 1) router.replace(`/tv/${dev[0].id}?tab=install&file=${encodeURIComponent(String(file || ''))}`);
      else setTvs(dev);
    });
  }, [file]);
  const name = file ? decodeURIComponent(String(file).split('/').pop()) : '';
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: top, padding: 16, gap: 12 }}>
        <Card><Txt bold style={{ writingDirection: 'ltr', textAlign: 'right' }}>{name}</Txt><Txt sub size={13} style={{ marginTop: 4 }}>اختر التلفزيون اللي تبي تثبّت عليه.</Txt></Card>
        {tvs && !tvs.length ? <Card><Txt sub>ما فيه تلفزيون مضاف بمفتاح Developer Mode.</Txt></Card> : null}
        {(tvs || []).map((tv) => (
          <Pressable key={tv.id} onPress={() => { tap(); router.replace(`/tv/${tv.id}?tab=install&file=${encodeURIComponent(String(file || ''))}`); }}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Ionicons name="tv" size={22} color={th.accent2} />
              <Txt bold style={{ flex: 1 }}>{tv.name}</Txt>
              <Ionicons name="chevron-back" size={18} color={th.dim} />
            </Card>
          </Pressable>
        ))}
        {tvs && !tvs.length ? <Btn title="أضف تلفزيون" icon="add" onPress={() => router.replace('/add')} /> : null}
      </ScrollView>
      <Header title="تثبيت تطبيق" back />
    </View>
  );
}
