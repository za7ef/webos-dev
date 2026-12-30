import { requireNativeModule } from 'expo-modules-core';

let mod = null;
try { mod = requireNativeModule('WebosSsh'); } catch { mod = null; }

// Engine error codes come first in the message ("BAD_PASSPHRASE", "HOSTKEY_CHANGED:SHA256:...").
export function errCode(e) {
  const m = String((e && e.message) || e || '');
  const c = /([A-Z_]{4,})(?::|\b)/.exec(m);
  return c ? c[1] : 'UNKNOWN';
}

function need() {
  if (!mod) throw new Error('ENGINE_MISSING');
  return mod;
}

export const ssh = {
  available: () => !!mod,
  fetchKey: (host, pass) => need().fetchKey(host, pass || '', 8),
  keyFingerprint: (key, pass) => need().keyFingerprint(key, pass || ''),
  connect: (id, host, port, key, pass, hostFP) => need().connect(id, host, port || 9922, key, pass || '', hostFP || '', 8),
  exec: async (id, cmd, timeoutSec = 30) => JSON.parse(await need().exec(id, cmd, timeoutSec)),
  luna: async (id, uri, payload = {}, timeoutSec = 30) => JSON.parse(await need().luna(id, uri, JSON.stringify(payload), timeoutSec)),
  lunaWait: async (id, uri, payload, okRegex, timeoutSec = 600) => JSON.parse(await need().lunaWait(id, uri, JSON.stringify(payload), okRegex, timeoutSec)),
  lunaStatus: (id) => (mod ? mod.lunaStatus(id) : ''),
  put: (id, localPath, remotePath) => need().put(id, localPath, remotePath),
  putProgress: (id) => (mod ? mod.putProgress(id) : ''),
  readFileBase64: (id, path, maxBytes = 512 * 1024) => need().readFileBase64(id, path, maxBytes),
  sha256File: (p) => need().sha256File(p),
  disconnect: (id) => (mod ? mod.disconnect(id) : Promise.resolve()),
  isConnected: (id) => (mod ? mod.isConnected(id) : false),
};

export const remote = {
  connect: (id, host, clientKey, pairingType = 'PROMPT', timeoutSec = 90) => need().ssapConnect(id, host, clientKey || '', pairingType, timeoutSec),
  sendPin: (id, pin) => need().ssapSendPin(id, String(pin).trim()),
  request: async (id, uri, payload = {}, timeoutSec = 10) => JSON.parse((await need().ssapRequest(id, uri, JSON.stringify(payload), timeoutSec)) || '{}'),
  pointer: (id, msg) => need().ssapPointer(id, msg),
  pointerFire: (id, msg) => need().ssapPointerFire(id, msg),
  pointerTakeError: () => need().ssapPointerTakeError(),
  ptrAdd: (id, dx, dy, sx, sy) => need().ssapPtrAdd(id, dx, dy, sx, sy),
  ptrError: (id) => need().ssapPtrError(id),
  disconnect: (id) => (mod ? mod.ssapDisconnect(id) : Promise.resolve()),
  connected: (id) => (mod ? mod.ssapConnected(id) : false),
  wake: (mac, host) => need().wake(mac, host || ''),
};
