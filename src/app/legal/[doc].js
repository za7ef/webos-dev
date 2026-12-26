import React from 'react';
import { View, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Header, Txt, Card, useTopPad } from '../../ui';
import { LEGAL } from '../../legal';

export default function Legal() {
  const { doc } = useLocalSearchParams();
  const d = LEGAL[String(doc)] || LEGAL.terms;
  const top = useTopPad();
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: top, padding: 16, paddingBottom: 60, gap: 12 }}>
        <Txt dim size={12}>آخر تحديث: {d.updated}</Txt>
        {d.sections.map(([h, b]) => (
          <Card key={h}><Txt bold size={16} style={{ marginBottom: 6 }}>{h}</Txt><Txt sub style={{ lineHeight: 23 }}>{b}</Txt></Card>
        ))}
      </ScrollView>
      <Header title={d.title} back />
    </View>
  );
}
