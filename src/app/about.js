import React from 'react';
import { View, ScrollView, Pressable, Linking, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Header, Txt, Card, useTopPad, tap } from '../ui';
import { th } from '../theme';
import { checkForUpdate } from '../components/UpdatePrompt';
import { APP_NAME, APP_VERSION, APP_BUILD, REPO, DEV_URL } from '../config';

function Row({ icon, label, onPress, ltr }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={th.accent2} />
      <Txt style={[{ flex: 1 }, ltr && { writingDirection: 'ltr', textAlign: 'right' }]}>{label}</Txt>
      <Ionicons name="chevron-back" size={16} color={th.dim} />
    </Pressable>
  );
}

export default function About() {
  const router = useRouter();
  const top = useTopPad();
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: top, padding: 16, paddingBottom: 60, gap: 14 }}>
        <View style={{ alignItems: 'center', gap: 8, marginVertical: 10 }}>
          <Image source={require('../../assets/icon.png')} style={{ width: 88, height: 88, borderRadius: 20 }} />
          <Txt bold size={22}>{APP_NAME}</Txt>
          <Txt sub style={{ writingDirection: 'ltr' }}>{`Version ${APP_VERSION} (Build ${APP_BUILD})`}</Txt>
          <Txt sub center size={13} style={{ lineHeight: 20 }}>ريموت لتلفزيونات LG، وتثبيت تطبيقات .ipk وإدارتها عن طريق Developer Mode، من جوالك.</Txt>
        </View>
        <Card style={{ paddingVertical: 2 }}>
          <Row icon="cloud-download-outline" label="تحقق من التحديثات" onPress={checkForUpdate} />
          <Row icon="document-text-outline" label="سياسة الاستخدام" onPress={() => router.push('/legal/terms')} />
          <Row icon="shield-checkmark-outline" label="سياسة الخصوصية" onPress={() => router.push('/legal/privacy')} />
          <Row icon="logo-github" label="المطوّر: github.com/za7ef" ltr onPress={() => Linking.openURL(DEV_URL)} />
          <Row icon="code-slash-outline" label="الكود المصدري" onPress={() => Linking.openURL(`https://github.com/${REPO}`)} />
        </Card>
        <Card>
          <Txt bold style={{ marginBottom: 6 }}>شكر وتراخيص</Txt>
          <Txt sub size={13} style={{ lineHeight: 21 }}>
            {'React Native و Expo (MIT)\nGo و golang.org/x/crypto (BSD-3-Clause)\ngithub.com/pkg/sftp (BSD-2-Clause)\ngithub.com/gorilla/websocket (BSD-2-Clause)\nIonicons و Material Design Icons (MIT / Apache-2.0)\nطريقة التثبيت مستوحاة من مشروع webOS Dev Manager من webosbrew.\nLG و webOS علامات تجارية لأصحابها، والتطبيق غير تابع لـ LG.'}
          </Txt>
          <Txt dim size={12} style={{ marginTop: 10, writingDirection: 'ltr' }}>Copyright © 2026 za7ef</Txt>
        </Card>
      </ScrollView>
      <Header title="حول التطبيق" back />
    </View>
  );
}
