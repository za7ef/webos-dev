import React, { useCallback, useEffect, useState } from 'react';
import { View, ScrollView, Pressable, ActionSheetIOS, Alert } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Header, Seg, useTopPad, tap } from '../../ui';
import { th } from '../../theme';
import { getTV, removeTV } from '../../tv';
import Remote from '../../components/Remote';
import Apps from '../../components/Apps';
import Install from '../../components/Install';
import DevMode from '../../components/DevMode';

export default function TVScreen() {
  const { id, tab: tab0, file } = useLocalSearchParams();
  const router = useRouter();
  const top = useTopPad();
  const [tv, setTv] = useState(null);
  const [tab, setTab] = useState(tab0 ? String(tab0) : 'remote');
  const [appsKey, setAppsKey] = useState(0);
  const [padOn, setPadOn] = useState(false); // the touchpad needs the page to stop scrolling
  const navigation = useNavigation();
  // iOS back-swipe is native and beats any JS gesture: turn it off on the remote tab (mouse pad,
  // D-pad swipes). Back stays available from the header button.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: tab !== 'remote', fullScreenGestureEnabled: false });
  }, [tab, navigation]);
  useFocusEffect(useCallback(() => { getTV(String(id)).then(setTv); }, [id]));

  const menu = () => ActionSheetIOS.showActionSheetWithOptions(
    { options: ['تعديل التلفزيون', 'حذف التلفزيون', 'إلغاء'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
    (i) => {
      if (i === 0) router.push(`/add?id=${tv.id}`);
      if (i === 1) Alert.alert('حذف التلفزيون؟', 'ينحذف من التطبيق مع مفتاحه.', [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'حذف', style: 'destructive', onPress: async () => { await removeTV(tv.id); router.replace('/'); } },
      ]);
    });

  return (
    <View style={{ flex: 1 }}>
      {tv ? (
        <ScrollView scrollEnabled={!(padOn && tab === 'remote')} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: top, padding: 16, paddingBottom: 60, gap: 14 }}>
          <Seg value={tab} onChange={setTab} options={[['remote', 'الريموت'], ['apps', 'التطبيقات'], ['install', 'التثبيت'], ['dev', 'Dev Mode']]} />
          <View style={{ display: tab === 'remote' ? 'flex' : 'none' }}><Remote tv={tv} onPad={setPadOn} /></View>
          {tab === 'apps' ? <Apps tv={tv} refreshKey={appsKey} /> : null}
          <View style={{ display: tab === 'install' ? 'flex' : 'none' }}><Install tv={tv} initialFile={file ? String(file) : null} onInstalled={() => setAppsKey((k) => k + 1)} /></View>
          {tab === 'dev' ? <DevMode tv={tv} /> : null}
        </ScrollView>
      ) : null}
      <Header title={tv ? tv.name : ''} back right={tv ? (
        <Pressable hitSlop={10} onPress={() => { tap(); menu(); }}><Ionicons name="ellipsis-horizontal-circle" size={26} color={th.text} /></Pressable>) : null} />
    </View>
  );
}
