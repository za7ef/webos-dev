import React from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import UpdatePrompt from '../components/UpdatePrompt';
import { SheetHost } from '../sheet';
import { th } from '../theme';

export default function Layout() {
  return (
    <SafeAreaProvider>
      {/* One place controls direction: rows and start/end mirror for Arabic. */}
      <View style={{ flex: 1, backgroundColor: th.bg, direction: 'rtl' }}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: th.bg }, animation: 'slide_from_left' }} />
        <UpdatePrompt />
        <SheetHost />
      </View>
    </SafeAreaProvider>
  );
}
