import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Fake only the native bridge/HTTP boundary; run the production transfer code.
const calls = [];
let selection, platform = 'android', available = true;
globalThis.__edenAssetsTest = {
  Capacitor: {
    getPlatform: () => platform,
    isPluginAvailable: () => available,
    convertFileSrc: uri => { calls.push(['convert', uri]); return 'https://localhost/_capacitor_file_/model.glb'; },
  },
  registerPlugin: name => {
    assert.equal(name, 'EdenAssets');
    return {
      pickModel: async options => { calls.push(['pick', options]); return selection; },
      releaseModel: async options => { calls.push(['release', options]); },
      chooseFolder: async options => { calls.push(['folder', options]); return { linked: true, name: 'GLB NEW' }; },
      getFolders: async () => ({ body: { linked: true, name: 'Characters' }, background: { linked: false, name: '' } }),
    };
  },
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@capacitor/core') return { url: 'eden-test:capacitor', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'eden-test:capacitor') return { format: 'module', source: 'export const { Capacitor, registerPlugin } = globalThis.__edenAssetsTest;', shortCircuit: true };
    return next(url, context);
  },
});
const api = await import('../src/lib/assetFolders.ts');
hooks.deregister();
const originalFetch = globalThis.fetch;
test.afterEach(() => { calls.length = 0; globalThis.fetch = originalFetch; });

test('offers folder access only when the Android plugin is installed', () => {
  platform = 'web'; assert.equal(api.hasFolderAccess(), false);
  platform = 'android'; available = false; assert.equal(api.hasFolderAccess(), false);
  available = true; assert.equal(api.hasFolderAccess(), true);
});
test('links each asset kind and restores the native folder grant status', async () => {
  assert.equal((await api.chooseAssetFolder('background')).name, 'GLB NEW');
  assert.deepEqual(calls[0], ['folder', { kind: 'background' }]);
  const restored = await api.linkedFolders();
  assert.equal(restored.body.linked, true); assert.equal(restored.background.linked, false);
});
test('imports the copied file and cleans up only after its bytes are read', async () => {
  selection = { filePath: 'file:///data/user/0/eden-import.glb', token: 'eden-import-123.glb' };
  globalThis.fetch = async url => { calls.push(['fetch', url]); return new Response(new Uint8Array([1,2,3])); };
  const blob = await api.pickAssetFromFolder('body');
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), new Uint8Array([1,2,3]));
  assert.deepEqual(calls.map(c => c[0]), ['pick','convert','fetch','release']);
  assert.deepEqual(calls.at(-1), ['release', { token: 'eden-import-123.glb' }]);
});
test('cancelling does not fetch or erase any file', async () => {
  selection = { cancelled: true };
  assert.equal(await api.pickAssetFromFolder('body'), undefined);
  assert.deepEqual(calls.map(c => c[0]), ['pick']);
});
test('cleans up the candidate even when reading it fails', async () => {
  selection = { filePath: 'file:///candidate.glb', token: 'eden-import-123.glb' };
  globalThis.fetch = async () => new Response('', { status: 404 });
  await assert.rejects(api.pickAssetFromFolder('background'), /could not be read/);
  assert.equal(calls.at(-1)[0], 'release');
});
