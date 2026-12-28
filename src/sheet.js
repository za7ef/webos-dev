// Action sheet: the native iOS sheet on iPhone; a simple bottom sheet on Android (same options/callback).
import React, { useEffect, useState } from 'react';
import { ActionSheetIOS, Platform, Modal, Pressable, View, BackHandler } from 'react-native';
import { Txt } from './ui';
import { th } from './theme';

let show = null;
export function showSheet(opts, cb) {
  if (Platform.OS === 'ios') return ActionSheetIOS.showActionSheetWithOptions(opts, cb);
  if (show) show({ opts, cb });
}

export function SheetHost() {
  const [s, setS] = useState(null);
  useEffect(() => { show = setS; return () => { show = null; }; }, []);
  if (!s) return null;
  const { opts, cb } = s;
  const pick = (i) => { setS(null); cb && cb(i); };
  const cancel = opts.cancelButtonIndex ?? opts.options.length - 1;
  return (
    <Modal transparent animationType="slide" onRequestClose={() => pick(cancel)}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }} onPress={() => pick(cancel)}>
        <Pressable style={{ backgroundColor: th.bg2, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 14, paddingBottom: 28, direction: 'rtl' }}>
          {opts.title ? <Txt bold center size={16} style={{ marginBottom: 4 }}>{opts.title}</Txt> : null}
          {opts.message ? <Txt sub center size={13} style={{ marginBottom: 8 }}>{opts.message}</Txt> : null}
          {opts.options.map((o, i) => (
            <Pressable key={i} onPress={() => pick(i)} style={({ pressed }) => ({ paddingVertical: 15, borderRadius: 12, backgroundColor: pressed ? th.card2 : 'transparent', marginTop: i === cancel ? 8 : 0 })}>
              <Txt center size={16} bold={i === cancel} style={{ color: i === opts.destructiveButtonIndex ? th.bad : i === cancel ? th.sub : th.text }}>{o}</Txt>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
