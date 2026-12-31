import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Fake only the native bridge boundary; run the production module.
const calls = [];
let native = true;
let status = {
  platform: 'android', native: true,
  wisprInstalled: true, wisprEnabled: true, wisprActive: true,
  keyboardInstalled: true, wisprPackage: 'ai.wispr', activeKeyboard: 'ai.wispr/.WisprIme',
};
let shared = '';
const dispatched = [];
const listeners = new Map();
globalThis.__sinVoiceTest = {
  Capacitor: {
    getPlatform: () => 'android',
    isNativePlatform: () => native,
    isPluginAvailable: name => name === 'SinVoiceInput',
  },
  registerPlugin: name => {
    assert.equal(name, 'SinVoiceInput');
    return {
      getStatus: async () => { calls.push('getStatus'); return status; },
      openKeyboardSettings: async () => { calls.push('settings'); },
      openKeyboardPicker: async () => { calls.push('picker'); },
      openWisprFlow: async () => { calls.push('openWispr'); return { opened: true, packageName: 'ai.wispr' }; },
      consumeSharedText: async () => { calls.push('consumeSharedText'); const text = shared; shared = ''; return { text }; },
    };
  },
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@capacitor/core') return { url: 'sin-voice-test:capacitor', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'sin-voice-test:capacitor') return { format: 'module', source: 'export const { Capacitor, registerPlugin } = globalThis.__sinVoiceTest;', shortCircuit: true };
    return next(url, context);
  },
});
const store = new Map();
globalThis.localStorage = {
  getItem: key => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, String(value)); },
  removeItem: key => { store.delete(key); },
};
if (typeof globalThis.CustomEvent === 'undefined') {
  globalThis.CustomEvent = class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
}
globalThis.window = {
  dispatchEvent(event) {
    dispatched.push(event);
    for (const listener of listeners.get(event.type) || []) listener(event);
    return true;
  },
  addEventListener(type, listener) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(listener);
  },
  removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
};
const api = await import('../src/lib/sinVoiceInput.ts');
hooks.deregister();

test.afterEach(() => { calls.length = 0; dispatched.length = 0; native = true; shared = ''; store.clear(); });

test('Wispr Flow is the preferred voice input by default and the choice persists', () => {
  assert.equal(api.readVoiceInputPreference(), 'wispr');
  assert.equal(api.saveVoiceInputPreference('android'), 'android');
  assert.equal(api.readVoiceInputPreference(), 'android');
  assert.ok(store.get(api.VOICE_INPUT_PREFERENCE_KEY));
  assert.equal(api.saveVoiceInputPreference('wispr'), 'wispr');
  assert.equal(api.readVoiceInputPreference(), 'wispr');
  // Invalid stored values return to the preferred default.
  store.set(api.VOICE_INPUT_PREFERENCE_KEY, 'other');
  assert.equal(api.readVoiceInputPreference(), 'wispr');
});

test('Wispr Flow is used when installed, enabled and active; Android is the fallback otherwise', () => {
  const ready = api.emptyVoiceInputStatus('android');
  Object.assign(ready, { native: true, wisprInstalled: true, wisprEnabled: true, wisprActive: true, keyboardInstalled: true });
  const wispr = api.resolveVoiceInputMode('wispr', ready);
  assert.equal(wispr.mode, 'wispr');
  assert.equal(wispr.fallback, false);
  assert.equal(wispr.usesAndroidMicrophone, false);

  assert.equal(api.resolveVoiceInputMode('android', ready).mode, 'android');
  assert.equal(api.resolveVoiceInputMode('android', ready).fallback, false);

  const missing = { ...ready, wisprInstalled: false, wisprEnabled: false, wisprActive: false };
  assert.equal(api.resolveVoiceInputMode('wispr', missing).mode, 'android');
  assert.equal(api.resolveVoiceInputMode('wispr', missing).fallback, true);
  assert.equal(api.resolveVoiceInputMode('wispr', missing).usesAndroidMicrophone, true);

  const disabled = { ...ready, wisprEnabled: false, wisprActive: false };
  assert.match(api.resolveVoiceInputMode('wispr', disabled).reason, /not enabled/i);
  const inactive = { ...ready, wisprActive: false };
  assert.match(api.resolveVoiceInputMode('wispr', inactive).reason, /another keyboard/i);

  const web = api.emptyVoiceInputStatus('web');
  assert.equal(api.resolveVoiceInputMode('wispr', web).mode, 'android');
  assert.equal(api.resolveVoiceInputMode('wispr', web).fallback, true);
});

test('native status reports keyboard state and never requests audio', async () => {
  status = { platform: 'android', native: true, wisprInstalled: true, wisprEnabled: true, wisprActive: false, keyboardInstalled: true, wisprPackage: 'ai.wispr', activeKeyboard: 'com.android/.Keyboard' };
  const result = await api.getVoiceInputStatus();
  assert.equal(result.native, true);
  assert.equal(result.wisprActive, false);
  assert.equal(result.activeKeyboard, 'com.android/.Keyboard');
  assert.deepEqual(calls, ['getStatus']);
  // The plugin exposes no microphone method at all.
  assert.deepEqual(Object.keys(api.SinVoiceInput).sort(), ['consumeSharedText', 'getStatus', 'openKeyboardPicker', 'openKeyboardSettings', 'openWisprFlow']);
  native = false;
  assert.equal((await api.getVoiceInputStatus()).native, false);
  assert.equal(api.hasNativeVoiceInput(), false);
});

test('Southern wording, regional expressions and punctuation are preserved exactly', () => {
  const spoken = "Y'all come on over, d'you hear? I reckon it's fixin' to rain — ain't that somethin'!";
  assert.equal(api.normalizeWisprTranscript('  ' + spoken + '\r\n'), spoken);
  assert.equal(api.appendTranscript('', spoken), spoken);
  assert.equal(api.appendTranscript("I'll tell you what,", spoken), "I'll tell you what, " + spoken);
  assert.equal(api.appendTranscript('Hold on...', ', wait a minute.'), 'Hold on..., wait a minute.');
  assert.equal(api.appendTranscript('Keep this draft', '   '), 'Keep this draft');
});

test('long dictation is kept whole and chunks rejoin without losing a character', () => {
  const line = "Well, bless your heart, that's a mighty fine deal — but I'll not pay a dime over twenty-five dollars. ";
  const long = line.repeat(140).trim();
  assert.ok(long.length > 12000);
  assert.equal(api.normalizeWisprTranscript(long), long);
  const chunks = api.transcriptChunks(long, 1000);
  assert.ok(chunks.length > 10);
  assert.ok(chunks.every(chunk => chunk.length <= 1000));
  assert.equal(chunks.join(''), long);
  assert.equal(api.appendTranscript('Draft: ', long), 'Draft: ' + long);
});

test('interruptions keep the partial draft and never rewrite earlier words', () => {
  let draft = '';
  draft = api.appendTranscript(draft, "Now, I was gonna say—");
  draft = api.appendTranscript(draft, "hold up, the total's wrong by six dollars.");
  assert.equal(draft, "Now, I was gonna say— hold up, the total's wrong by six dollars.");
});

test('shared text arrives once in the chat input, including after app switching', async () => {
  shared = "  Git me that there 20% off coupon, would ya?\n";
  const delivered = await api.consumePendingSharedText();
  assert.equal(delivered, "Git me that there 20% off coupon, would ya?");
  const event = dispatched.find(item => item.type === api.CHAT_INPUT_EVENT);
  assert.equal(event.detail.text, "Git me that there 20% off coupon, would ya?");
  assert.equal(api.appendTranscript('Find this:', event.detail.text), 'Find this: Git me that there 20% off coupon, would ya?');
  // Consumed once: a second resume does not paste it again.
  dispatched.length = 0;
  assert.equal(await api.consumePendingSharedText(), '');
  assert.equal(dispatched.length, 0);
});

test('offline fallback works without any native bridge', async () => {
  native = false;
  assert.equal(await api.openAndroidKeyboardSettings(), false);
  assert.equal(await api.openAndroidKeyboardPicker(), false);
  assert.deepEqual(await api.openWisprFlowApp(), { opened: false, packageName: '' });
  assert.equal(await api.consumePendingSharedText(), '');
  assert.equal(api.requestChatInputText('  Hey there! '), 'Hey there!');
  const changed = [];
  const unsubscribe = api.subscribeVoiceInputPreference(value => changed.push(value));
  api.saveVoiceInputPreference('android');
  api.saveVoiceInputPreference('wispr');
  unsubscribe();
  assert.deepEqual(changed, ['android', 'wispr']);
});
