import React, { useCallback, useState } from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Header, Txt, Card, Btn, useTopPad, tap } from '../ui';
import { listTVs } from '../tv';
import { th } from '../theme';

export default function Home() {
  const router = useRouter();
  const top = useTopPad();
  const [tvs, setTvs] = useState(null);
  useFocusEffect(useCallback(() => { listTVs().then(setTvs); }, []));
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: top, padding: 16, paddingBottom: 60, gap: 12 }}>
        {tvs && !tvs.length ? (
          <Card style={{ alignItems: 'center', paddingVertical: 30, gap: 10 }}>
            <Ionicons name="tv-outline" size={46} color={th.accent2} />
            <Txt bold size={18}>ما فيه تلفزيون مضاف</Txt>
            <Txt sub center>أضف تلفزيون LG عشان تتحكم فيه كريموت، وتثبّت تطبيقات .ipk عن طريق Developer Mode.</Txt>
          </Card>
        ) : null}
        {(tvs || []).map((tv) => (
          <Pressable key={tv.id} onPress={() => { tap(); router.push(`/tv/${tv.id}`); }}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: th.card2, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="tv" size={24} color={th.accent2} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt bold size={16}>{tv.name}</Txt>
                <Txt sub size={13} style={{ writingDirection: 'ltr', textAlign: 'right' }}>{tv.host}</Txt>
              </View>
              <Ionicons name="chevron-back" size={18} color={th.dim} />
            </Card>
          </Pressable>
        ))}
        <Btn title="أضف تلفزيون" icon="add" onPress={() => router.push('/add')} />
      </ScrollView>
      <Header title="webOS Dev" right={
        <Pressable hitSlop={10} onPress={() => { tap(); router.push('/about'); }}>
          <Ionicons name="information-circle-outline" size={26} color={th.text} />
        </Pressable>} />
    </View>
  );
}
