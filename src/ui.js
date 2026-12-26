import React from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { th } from './theme';

// English text inside the Arabic UI keeps its own direction.
const STRONG = /[A-Za-z\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
function dirOf(children) {
  const s = Array.isArray(children) ? children.filter((c) => typeof c === 'string' || typeof c === 'number').join('') : typeof children === 'string' ? children : '';
  const m = s.match(STRONG);
  return m && /[A-Za-z]/.test(m[0]) ? 'ltr' : 'rtl';
}

export function Txt({ style, children, sub, dim, bold, size = 15, center, ...rest }) {
  return (
    <Text {...rest} style={[{ color: dim ? th.dim : sub ? th.sub : th.text, fontSize: size, fontWeight: bold ? '700' : '400',
      textAlign: center ? 'center' : undefined, writingDirection: dirOf(children) }, style]}>{children}</Text>
  );
}

export const tap = (kind = 'light') => {
  const map = { light: Haptics.ImpactFeedbackStyle.Light, medium: Haptics.ImpactFeedbackStyle.Medium, heavy: Haptics.ImpactFeedbackStyle.Heavy };
  Haptics.impactAsync(map[kind] || map.light).catch(() => {});
};

export function Btn({ title, icon, onPress, kind = 'primary', busy, disabled, style, small }) {
  const bg = kind === 'primary' ? th.accent : kind === 'danger' ? 'rgba(239,68,68,0.16)' : th.card2;
  const fg = kind === 'danger' ? th.bad : '#fff';
  return (
    <Pressable disabled={disabled || busy} onPress={() => { tap(); onPress && onPress(); }}
      style={({ pressed }) => [{ backgroundColor: bg, borderRadius: 14, paddingVertical: small ? 9 : 14, paddingHorizontal: 14,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : null}
      {title ? <Txt bold size={small ? 14 : 15} style={{ color: fg }}>{title}</Txt> : null}
    </Pressable>
  );
}

export function Card({ children, style }) {
  return <View style={[{ backgroundColor: th.card, borderRadius: 18, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: th.line }, style]}>{children}</View>;
}

export function Field({ label, hint, ...props }) {
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Txt sub size={13} style={{ marginBottom: 6 }}>{label}</Txt> : null}
      <TextInput placeholderTextColor={th.dim} autoCorrect={false} autoCapitalize="none" {...props}
        style={[{ backgroundColor: th.bg2, color: th.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16,
          borderWidth: StyleSheet.hairlineWidth, borderColor: th.line, textAlign: 'right' }, props.style]} />
      {hint ? <Txt dim size={12} style={{ marginTop: 5 }}>{hint}</Txt> : null}
    </View>
  );
}

export const HEADER_H = 52;

// Top bar with a progressive blur: content fades and blurs softly as it passes under it, no hard edge.
export function Header({ title, back, right }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, paddingTop: insets.top }}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { bottom: -28 }]}>
        <MaskedView style={StyleSheet.absoluteFill}
          maskElement={<LinearGradient colors={['#000', '#000', 'rgba(0,0,0,0.55)', 'transparent']} locations={[0, 0.5, 0.78, 1]} style={StyleSheet.absoluteFill} />}>
          <BlurView intensity={40} tint="systemUltraThinMaterialDark" style={StyleSheet.absoluteFill} />
          <LinearGradient colors={[th.bg + 'E6', th.bg + '80', 'transparent']} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>
      <View style={{ height: HEADER_H, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
        {back ? (
          <Pressable hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-forward" size={20} color={th.text} />
          </Pressable>
        ) : null}
        <Txt bold size={20} numberOfLines={1} style={{ flex: 1 }}>{title}</Txt>
        {right}
      </View>
    </View>
  );
}

export function useTopPad() {
  const insets = useSafeAreaInsets();
  return insets.top + HEADER_H + 8;
}

export function Seg({ value, onChange, options }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: th.bg2, borderRadius: 14, padding: 4, gap: 4 }}>
      {options.map(([k, label]) => (
        <Pressable key={k} onPress={() => { tap(); onChange(k); }}
          style={{ flex: 1, paddingVertical: 9, borderRadius: 10, backgroundColor: value === k ? th.card2 : 'transparent', alignItems: 'center' }}>
          <Txt bold={value === k} size={13} sub={value !== k}>{label}</Txt>
        </Pressable>
      ))}
    </View>
  );
}
