// «الريموت»: LG SSAP over WebSocket. Works without Developer Mode; the first time the TV asks to accept the pairing.
import React, { useEffect, useRef, useState } from 'react';
import { View, Animated, Platform, Pressable, PanResponder, TextInput, Modal, ScrollView, Image, Alert, ActivityIndicator, StyleSheet, KeyboardAvoidingView } from 'react-native';
import { showSheet } from '../sheet';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Txt, Btn, Card, Seg, tap } from '../ui';
import { th } from '../theme';
import { connectRemote, rc, errText, getTV, fetchMacSSH } from '../tv';
import { remote } from '../../modules/webos-ssh/src';
import Voice from './Voice';

function Key({ icon, mci, label, onPress, onLongPress, style, color, size = 22, bg }) {
  return (
    <Pressable onPress={() => { tap(); onPress && onPress(); }} onLongPress={onLongPress} delayLongPress={350}
      style={({ pressed }) => [styles.key, bg && { backgroundColor: bg }, pressed && { opacity: 0.6, transform: [{ scale: 0.95 }] }, style]}>
      {mci ? <MaterialCommunityIcons name={mci} size={size} color={color || th.text} />
        : icon ? <Ionicons name={icon} size={size} color={color || th.text} /> : null}
      {label ? <Txt bold size={icon || mci ? 11 : 17} sub={!!(icon || mci)} style={{ marginTop: icon || mci ? 3 : 0, color: color }}>{label}</Txt> : null}
    </Pressable>
  );
}

export default function Remote({ tv: tv0, onPad }) {
  const [tv, setTv] = useState(tv0);
  const [state, setState] = useState('idle'); // idle | connecting | prompt | pin | ok | err
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [mode, setMode] = useState('keys');
  const [nums, setNums] = useState(false);
  const [kb, setKb] = useState(false);
  const [apps, setApps] = useState(null);
  const [muted, setMuted] = useState(false);
  const [msg, setMsg] = useState('');

  const flash = (t) => { setMsg(t); setTimeout(() => setMsg((m) => (m === t ? '' : m)), 2500); };
  const run = (p) => Promise.resolve().then(p).catch((e) => {
    if (/REMOTE_NOT_CONNECTED|REMOTE_CLOSED/.test(String(e && e.message))) setState('idle');
    flash(errText(e));
  });

  const connect = async (pairingType = 'PROMPT') => {
    setErr(''); setPin(''); setState('connecting');
    try {
      await connectRemote(tv, () => setState(pairingType === 'PIN' ? 'pin' : 'prompt'), pairingType);
      setState('ok');
      getTV(tv.id).then((t) => t && setTv(t));
      rc.req(tv, 'ssap://audio/getStatus').then((r) => setMuted(!!r.mute)).catch(() => {});
    } catch (e) { setErr(errText(e)); setState('err'); }
  };
  useEffect(() => { if (remote.connected(tv.id)) setState('ok'); else connect(); }, []);
  useEffect(() => { setTv(tv0); }, [tv0]);
  useEffect(() => { onPad && onPad(mode === 'pad' && state === 'ok'); }, [mode, state]);

  const btn = (name) => run(() => rc.button(tv, name));
  const req = (uri, payload) => run(() => rc.req(tv, uri, payload));

  const sendPin = () => { tap('medium'); rc.sendPin(tv, pin).catch((e) => setErr(errText(e))); };

  const wake = async () => {
    if (!tv.mac && tv.hasKey) {
      try { const mac = await fetchMacSSH(tv); if (mac) { const t = { ...tv, mac }; setTv(t); return wakeWith(t); } } catch {}
    }
    return wakeWith(tv);
  };
  const wakeWith = (tv) => {
    if (!tv.mac) { Alert.alert('التشغيل عن بعد', 'ما فيه عنوان MAC محفوظ. اتصل بالريموت مرة والتلفزيون شغال عشان ينحفظ تلقائي، أو اكتبه من «تعديل التلفزيون».'); return; }
    run(async () => {
      await rc.wake(tv);
      flash('انرسل أمر التشغيل. لو ما اشتغل التلفزيون، فعّل «التشغيل عبر Wi-Fi» (Turn on via Wi-Fi / Mobile) من الإعدادات ← عام ← الأجهزة.');
      setTimeout(() => { if (!remote.connected(tv.id)) connect(); }, 8000);
    });
  };

  const powerOff = () => Alert.alert('إطفاء التلفزيون؟', '', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'إطفاء', style: 'destructive', onPress: () => req('ssap://system/turnOff') },
  ]);

  const inputs = () => run(async () => {
    const r = await rc.req(tv, 'ssap://tv/getExternalInputList');
    const list = r.devices || [];
    if (!list.length) { flash('ما فيه مداخل.'); return; }
    showSheet(
      { title: 'غيّر المدخل', options: [...list.map((d) => d.label || d.id), 'إلغاء'], cancelButtonIndex: list.length },
      (i) => { if (i < list.length) req('ssap://tv/switchInput', { inputId: list[i].id }); });
  });

  const openApps = async () => {
    setApps([]);
    try {
      const r = await rc.req(tv, 'ssap://com.webos.applicationManager/listLaunchPoints');
      setApps((r.launchPoints || []).map((a) => ({ id: a.id, title: a.title, icon: a.icon || a.largeIcon })).sort((a, b) => String(a.title).localeCompare(String(b.title))));
    } catch (e) { setApps(null); run(() => { throw e; }); }
  };

  const toast = () => req('ssap://system.notifications/createToast', { message: 'تجربة من webOS Dev 👋' }).then(() => flash('انرسل الإشعار للتلفزيون.'));

  if (state !== 'ok') {
    return (
      <Card style={{ alignItems: 'center', gap: 12, paddingVertical: 26 }}>
        {state === 'connecting' || state === 'prompt' ? <ActivityIndicator color={th.accent2} size="large" /> : <Ionicons name="game-controller-outline" size={42} color={th.accent2} />}
        <Txt bold size={17} center>
          {state === 'pin' ? 'اكتب الرمز اللي طالع على التلفزيون' : state === 'prompt' ? 'اقبل الاقتران على التلفزيون' : state === 'connecting' ? 'جاري الاتصال بالريموت…' : 'الريموت غير متصل'}
        </Txt>
        {state === 'prompt' ? <Txt sub center>بتطلع رسالة على شاشة التلفزيون، اضغط «قبول» بالريموت الأصلي. هذا مرة وحدة بس.</Txt> : null}
        {state === 'pin' ? (
          <View style={{ alignSelf: 'stretch', gap: 10 }}>
            <TextInput value={pin} onChangeText={setPin} keyboardType="number-pad" autoFocus placeholder="12345678" placeholderTextColor={th.dim}
              style={{ backgroundColor: th.bg2, color: th.text, borderRadius: 12, padding: 12, fontSize: 22, textAlign: 'center', letterSpacing: 4 }} />
            <Btn title="أرسل الرمز" icon="checkmark" disabled={!pin.trim()} onPress={sendPin} />
          </View>
        ) : null}
        {err ? <Txt selectable center style={{ color: '#FCA5A5', lineHeight: 21 }}>{err}</Txt> : null}
        {state === 'idle' || state === 'err' ? (
          <View style={{ alignSelf: 'stretch', gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn title="اتصل" icon="link" onPress={() => connect('PROMPT')} style={{ flex: 1 }} />
              <Btn title="شغّل التلفزيون" icon="power" kind="secondary" onPress={wake} style={{ flex: 1 }} />
            </View>
            <Btn title="الاقتران بالرمز (PIN)" icon="keypad-outline" kind="secondary" onPress={() => connect('PIN')} />
          </View>
        ) : null}
      </Card>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {/* Top row */}
      <View style={styles.row}>
        <Key icon="power" label="إطفاء" color={th.bad} onPress={powerOff} />
        <Key icon="flash-outline" label="تشغيل" onPress={wake} />
        <Key mci="import" label="المدخل" onPress={inputs} />
        <Key icon="settings-outline" label="الإعدادات" onPress={() => btn('MENU')} />
        <Key icon="apps" label="التطبيقات" onPress={openApps} />
      </View>

      <Voice tv={tv} />

      <Seg value={mode} onChange={setMode} options={[['keys', 'أزرار'], ['pad', 'ماوس'], ['num', 'أرقام']]} />

      {mode === 'keys' ? (
        <>
          {/* D-pad */}
          <View style={{ alignItems: 'center', marginVertical: 4 }}>
            <View style={styles.dpad}>
              <Pressable onPress={() => { tap(); btn('UP'); }} style={[styles.arrow, { top: 6, left: 72 }]}><Ionicons name="chevron-up" size={30} color={th.text} /></Pressable>
              <Pressable onPress={() => { tap(); btn('DOWN'); }} style={[styles.arrow, { bottom: 6, left: 72 }]}><Ionicons name="chevron-down" size={30} color={th.text} /></Pressable>
              {/* LTR layout inside: left is left on the TV */}
              <Pressable onPress={() => { tap(); btn('LEFT'); }} style={[styles.arrow, { left: 6, top: 72 }]}><Ionicons name="chevron-back" size={30} color={th.text} style={{ transform: [{ scaleX: 1 }] }} /></Pressable>
              <Pressable onPress={() => { tap(); btn('RIGHT'); }} style={[styles.arrow, { right: 6, top: 72 }]}><Ionicons name="chevron-forward" size={30} color={th.text} /></Pressable>
              <Pressable onPress={() => { tap('medium'); btn('ENTER'); }} style={({ pressed }) => [styles.ok, pressed && { opacity: 0.7 }]}><Txt bold size={18}>OK</Txt></Pressable>
            </View>
          </View>
          <View style={styles.row}>
            <Key icon="arrow-undo" label="رجوع" onPress={() => btn('BACK')} />
            <Key icon="home" label="الرئيسية" onPress={() => btn('HOME')} />
            <Key icon="information" label="Info" onPress={() => btn('INFO')} />
            <Key icon="close" label="خروج" onPress={() => btn('EXIT')} />
          </View>
          {/* Volume / channel rockers */}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={styles.rocker}>
              <Key icon="add" onPress={() => req('ssap://audio/volumeUp')} style={styles.rockKey} />
              <Pressable onPress={() => { tap(); req('ssap://audio/setMute', { mute: !muted }).then(() => setMuted(!muted)); }} style={{ paddingVertical: 6, alignItems: 'center' }}>
                <Ionicons name={muted ? 'volume-mute' : 'volume-medium'} size={22} color={muted ? th.accent2 : th.sub} />
                <Txt sub size={11}>الصوت</Txt>
              </Pressable>
              <Key icon="remove" onPress={() => req('ssap://audio/volumeDown')} style={styles.rockKey} />
            </View>
            <View style={styles.rocker}>
              <Key icon="chevron-up" onPress={() => req('ssap://tv/channelUp')} style={styles.rockKey} />
              <View style={{ paddingVertical: 6, alignItems: 'center' }}>
                <MaterialCommunityIcons name="television-classic" size={22} color={th.sub} />
                <Txt sub size={11}>القناة</Txt>
              </View>
              <Key icon="chevron-down" onPress={() => req('ssap://tv/channelDown')} style={styles.rockKey} />
            </View>
          </View>
          {/* Media (LTR so rewind stays on the left) */}
          <View style={[styles.row, { direction: 'ltr' }]}>
            <Key icon="play-back" onPress={() => req('ssap://media.controls/rewind')} />
            <Key icon="play" onPress={() => req('ssap://media.controls/play')} />
            <Key icon="pause" onPress={() => req('ssap://media.controls/pause')} />
            <Key icon="stop" onPress={() => req('ssap://media.controls/stop')} />
            <Key icon="play-forward" onPress={() => req('ssap://media.controls/fastForward')} />
          </View>
          <View style={[styles.row, { direction: 'ltr' }]}>
            {[['RED', th.red], ['GREEN', th.green], ['YELLOW', th.yellow], ['BLUE', th.blue]].map(([n, c]) => (
              <Pressable key={n} onPress={() => { tap(); btn(n); }} style={({ pressed }) => [styles.color, { backgroundColor: c }, pressed && { opacity: 0.6 }]} />
            ))}
          </View>
        </>
      ) : mode === 'pad' ? (
        <TouchPad tv={tv} onError={(e) => run(() => { throw e; })} />
      ) : (
        <View style={{ gap: 10, direction: 'ltr' }}>
          {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['-', '0', 'back']].map((r, i) => (
            <View key={i} style={styles.row}>
              {r.map((n) => n === 'back' ? <Key key={n} icon="arrow-undo" onPress={() => btn('BACK')} style={styles.num} />
                : n === '-' ? <Key key={n} label="-" onPress={() => btn('DASH')} style={styles.num} />
                : <Key key={n} label={n} onPress={() => btn(n)} style={styles.num} />)}
            </View>
          ))}
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn title="الكيبورد" icon="keypad-outline" kind="secondary" onPress={() => setKb(true)} style={{ flex: 1 }} />
        <Btn title="إشعار تجريبي" icon="notifications-outline" kind="secondary" onPress={toast} style={{ flex: 1 }} />
      </View>

      {msg ? <Card><Txt sub size={13} style={{ lineHeight: 20 }}>{msg}</Txt></Card> : null}

      {kb ? <Keyboard tv={tv} onClose={() => setKb(false)} onError={(e) => flash(errText(e))} /> : null}
      <AppsSheet apps={apps} onClose={() => setApps(null)} onLaunch={(a) => { setApps(null); req('ssap://system.launcher/launch', { id: a.id }); }} />
    </View>
  );
}

const IOS = Platform.OS === 'ios';

// Touchpad: one finger moves the pointer, a tap clicks, two fingers scroll. Moves are batched every ~16 ms.
function TouchPad({ tv, onError }) {
  const acc = useRef({ dx: 0, dy: 0, sx: 0, sy: 0 });
  const last = useRef({ x: 0, y: 0, moved: 0, t: 0, two: false });
  const sending = useRef(false);
  useEffect(() => {
    const iv = setInterval(async () => {
      if (sending.current) return;
      const a = acc.current;
      const dx = Math.round(a.dx), dy = Math.round(a.dy), sy = Math.round(a.sy), sx = Math.round(a.sx);
      if (!dx && !dy && !sy && !sx) return;
      if (IOS) {
        // iOS only: hand off without awaiting (see WebosSshModule.swift). Same batching and speed as before.
        if (dx || dy) { if (!remote.pointerFire(tv.id, `type:move\ndx:${dx}\ndy:${dy}\ndown:0\n\n`)) return; a.dx -= dx; a.dy -= dy; }
        if (sx || sy) { if (remote.pointerFire(tv.id, `type:scroll\ndx:${sx}\ndy:${sy}\n\n`)) { a.sx -= sx; a.sy -= sy; } }
        const e = remote.pointerTakeError(); if (e) onError(new Error(e));
        return;
      }
      a.dx -= dx; a.dy -= dy; a.sx -= sx; a.sy -= sy;
      sending.current = true;
      try {
        if (dx || dy) await rc.move(tv, dx, dy, false);
        if (sx || sy) await rc.scroll(tv, sx, sy);
      } catch (e) { onError(e); } finally { sending.current = false; }
    }, 16);
    return () => clearInterval(iv);
  }, []);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e, g) => { last.current = { x: g.dx, y: g.dy, moved: 0, t: Date.now(), two: false }; },
    onPanResponderMove: (e, g) => {
      const l = last.current;
      const ddx = g.dx - l.x, ddy = g.dy - l.y;
      l.x = g.dx; l.y = g.dy; l.moved += Math.abs(ddx) + Math.abs(ddy);
      if (g.numberActiveTouches >= 2) { l.two = true; acc.current.sy += ddy / 4; acc.current.sx += ddx / 4; }
      else { acc.current.dx += ddx * 1.6; acc.current.dy += ddy * 1.6; }
    },
    onPanResponderRelease: () => {
      const l = last.current;
      if (!l.two && l.moved < 8 && Date.now() - l.t < 300) { tap('medium'); rc.click(tv).catch(onError); }
    },
  })).current;
  return (
    <View>
      {/* Mouse area and scroll strip are siblings so each owns its touches (no capture fight). */}
      <View style={[styles.pad, { padding: 0 }]}>
        <View {...pan.panHandlers} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 20, paddingLeft: STRIP_W + 20 }]}>
          <MaterialCommunityIcons name="gesture-tap" size={34} color={th.dim} />
          <Txt dim size={13} center style={{ marginTop: 8 }}>حرّك إصبع للماوس، اضغط ضغطة للنقر، وإصبعين للتمرير. الشريط الجانبي للتمرير.</Txt>
        </View>
        <ScrollStrip tv={tv} />
      </View>
      <View style={[styles.row, { marginTop: 10 }]}>
        <Key icon="arrow-undo" label="رجوع" onPress={() => rc.button(tv, 'BACK').catch(onError)} />
        <Key icon="home" label="الرئيسية" onPress={() => rc.button(tv, 'HOME').catch(onError)} />
        <Key mci="cursor-default-click" label="نقر" onPress={() => rc.click(tv).catch(onError)} />
      </View>
    </View>
  );
}

// Vertical scroll strip on the left side of the pad: one finger up/down scrolls the TV page.
// Same native accumulator as the pad (smooth, off the JS thread). Kept off the very edge on Android
// so it doesn't fight the system back gesture.
const STRIP_W = 44;
const STRIP_INSET = Platform.OS === 'android' ? 18 : 6;
function ScrollStrip({ tv }) {
  const h = useRef(300);
  const y = useRef(new Animated.Value(0)).current;
  const pos = useRef({ last: 0, travel: 0, base: 0 });
  const active = useRef(new Animated.Value(0)).current;
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: () => { pos.current.last = 0; pos.current.travel = 0; tap(); Animated.timing(active, { toValue: 1, duration: 120, useNativeDriver: true }).start(); },
    onPanResponderMove: (e, g) => {
      const p = pos.current;
      const d = g.dy - p.last; p.last = g.dy;
      remote.ptrAdd(tv.id, 0, 0, 0, d * 0.6);
      // handle follows the finger and wraps, like a wheel
      const range = Math.max(40, h.current - 60);
      p.base = (((p.base + d) % range) + range) % range;
      y.setValue(p.base);
      p.travel += Math.abs(d);
      if (p.travel > 36) { p.travel = 0; tap(); }
    },
    onPanResponderRelease: () => Animated.timing(active, { toValue: 0, duration: 200, useNativeDriver: true }).start(),
    onPanResponderTerminate: () => Animated.timing(active, { toValue: 0, duration: 200, useNativeDriver: true }).start(),
  })).current;
  return (
    <View {...pan.panHandlers} onLayout={(e) => { h.current = e.nativeEvent.layout.height; }}
      style={{ position: 'absolute', left: STRIP_INSET, top: 10, bottom: 10, width: STRIP_W, borderRadius: STRIP_W / 2, backgroundColor: th.bg2, borderWidth: StyleSheet.hairlineWidth, borderColor: th.line, alignItems: 'center', overflow: 'hidden' }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: th.accent, opacity: active.interpolate({ inputRange: [0, 1], outputRange: [0, 0.12] }) }]} />
      <Ionicons name="chevron-up" size={14} color={th.dim} style={{ marginTop: 6 }} />
      <Animated.View style={{ position: 'absolute', top: 24, width: 6, height: 36, borderRadius: 3, backgroundColor: th.sub, opacity: 0.7, transform: [{ translateY: y }] }} />
      <Ionicons name="chevron-down" size={14} color={th.dim} style={{ position: 'absolute', bottom: 6 }} />
    </View>
  );
}

// Live keyboard: what is typed on the phone appears on the TV right away (IME insertText / deleteCharacters).
function Keyboard({ tv, onClose, onError }) {
  const [text, setText] = useState('');
  const prev = useRef('');
  const q = useRef(Promise.resolve());
  const push = (fn) => { q.current = q.current.then(fn).catch(onError); };
  const change = (next) => {
    const old = prev.current;
    let i = 0;
    while (i < old.length && i < next.length && old[i] === next[i]) i++;
    const del = old.length - i;
    const ins = next.slice(i);
    prev.current = next;
    setText(next);
    if (del > 0) push(() => rc.req(tv, 'ssap://com.webos.service.ime/deleteCharacters', { count: del }));
    if (ins) push(() => rc.req(tv, 'ssap://com.webos.service.ime/insertText', { text: ins, replace: 0 }));
  };
  const enter = () => { tap('medium'); push(() => rc.req(tv, 'ssap://com.webos.service.ime/sendEnterKey')); prev.current = ''; setText(''); };
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Pressable style={styles.back} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Txt bold size={17}>الكيبورد</Txt>
          <Txt sub size={13} style={{ marginTop: 4, marginBottom: 10 }}>افتح خانة كتابة على التلفزيون (بحث مثلًا)، واللي تكتبه هنا يطلع هناك على طول.</Txt>
          <TextInput autoFocus value={text} onChangeText={change} onSubmitEditing={enter} blurOnSubmit={false} returnKeyType="send"
            autoCorrect={false} autoCapitalize="none" placeholder="اكتب…" placeholderTextColor={th.dim}
            style={{ backgroundColor: th.bg2, color: th.text, borderRadius: 12, padding: 12, fontSize: 17, textAlign: 'right' }} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Btn title="Enter" icon="return-down-back" onPress={enter} style={{ flex: 1 }} />
            <Btn title="إغلاق" kind="secondary" onPress={onClose} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function AppsSheet({ apps, onClose, onLaunch }) {
  return (
    <Modal visible={!!apps} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.back} onPress={onClose}>
        <Pressable style={[styles.sheet, { maxHeight: '75%' }]} onPress={() => {}}>
          <Txt bold size={17} style={{ marginBottom: 10 }}>تطبيقات التلفزيون</Txt>
          {apps && !apps.length ? <ActivityIndicator color={th.accent2} style={{ margin: 30 }} /> : null}
          <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 20 }}>
            {(apps || []).map((a) => (
              <Pressable key={a.id} onPress={() => { tap(); onLaunch(a); }} style={({ pressed }) => [{ width: '30.5%', alignItems: 'center', padding: 8, borderRadius: 14, backgroundColor: th.card2 }, pressed && { opacity: 0.6 }]}>
                {a.icon ? <Image source={{ uri: a.icon }} style={{ width: 52, height: 52, borderRadius: 12 }} /> : <Ionicons name="apps" size={40} color={th.sub} />}
                <Txt size={12} numberOfLines={2} center style={{ marginTop: 6 }}>{a.title}</Txt>
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  key: { flex: 1, minHeight: 58, borderRadius: 16, backgroundColor: th.card, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: th.line },
  dpad: { width: 220, height: 220, borderRadius: 110, backgroundColor: th.card, borderWidth: StyleSheet.hairlineWidth, borderColor: th.line, direction: 'ltr' },
  arrow: { position: 'absolute', width: 76, height: 76, alignItems: 'center', justifyContent: 'center' },
  ok: { position: 'absolute', left: 65, top: 65, width: 90, height: 90, borderRadius: 45, backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center' },
  rocker: { flex: 1, borderRadius: 18, backgroundColor: th.card, padding: 6, alignItems: 'stretch', borderWidth: StyleSheet.hairlineWidth, borderColor: th.line },
  rockKey: { flex: 0, minHeight: 50, backgroundColor: th.card2, borderWidth: 0 },
  color: { flex: 1, height: 26, borderRadius: 13 },
  num: { minHeight: 62 },
  pad: { height: 300, borderRadius: 22, backgroundColor: th.card, borderWidth: StyleSheet.hairlineWidth, borderColor: th.line, alignItems: 'center', justifyContent: 'center', padding: 20 },
  back: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: th.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 34 },
});
