import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installAndroidAssets } from '../scripts/install-android-assets.mjs';

async function withActivity(source, run) {
  const project = await mkdtemp(join(tmpdir(), 'eden-android-'));
  const directory = join(project, 'android/app/src/main/java/com/firedragon/priscilla');
  await mkdir(directory, { recursive: true });
  const activity = join(directory, 'MainActivity.java');
  await writeFile(activity, source);
  await writeFile(join(project, 'android/app/build.gradle'), 'android { }\n');
  const manifestDir = join(project, 'android/app/src/main');
  await mkdir(manifestDir, { recursive: true });
  await writeFile(join(manifestDir, 'AndroidManifest.xml'), '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application /></manifest>');
  try { await run(project, directory, activity); }
  finally { await rm(project, { recursive: true, force: true }); }
}
const prefix = 'package com.firedragon.priscilla;\nimport com.getcapacitor.BridgeActivity;\n';
test('installs the folder plugin into a freshly generated Capacitor project', async () => {
  await withActivity(prefix + 'public class MainActivity extends BridgeActivity {}', async (project, directory, activity) => {
    await installAndroidAssets(project);
    const source = await readFile(activity, 'utf8');
    assert.ok(source.indexOf('registerPlugin(EdenAssetsPlugin.class);') < source.indexOf('super.onCreate(savedInstanceState);'));
    assert.ok(source.indexOf('registerPlugin(EdenVoicePlugin.class);') < source.indexOf('super.onCreate(savedInstanceState);'));
    assert.ok(source.indexOf('registerPlugin(EdenCameraPlugin.class);') < source.indexOf('super.onCreate(savedInstanceState);'));
    assert.ok(source.indexOf('registerPlugin(EdenEverywherePlugin.class);') < source.indexOf('super.onCreate(savedInstanceState);'));
    assert.ok(source.indexOf('registerPlugin(EdenKeyboardPlugin.class);') < source.indexOf('super.onCreate(savedInstanceState);'));
    assert.ok(source.indexOf('registerPlugin(EdenInferencePlugin.class);') < source.indexOf('super.onCreate(savedInstanceState);'));
    assert.match(source, /getEdenInference/);
    assert.match(source, /JavascriptInterface public String modelName\(\)/);
    assert.match(source, /JavascriptInterface public boolean isNativeLoaded\(\)/);
    assert.ok(source.indexOf('registerPlugin(SinVoiceInputPlugin.class);') < source.indexOf('super.onCreate(savedInstanceState);'));
    for (const file of ['EdenAssetsPlugin.java', 'EdenVoicePlugin.java', 'EdenCameraPlugin.java', 'EdenKeyboardPlugin.java', 'EdenInferencePlugin.java', 'EdenEverywherePlugin.java', 'BubbleOverlayService.java', 'OfflineSpeech.java', 'GlbImport.java', 'SinVoiceInputPlugin.java', 'SinVoiceShareActivity.java']) {
      assert.equal(await readFile(join(directory, file), 'utf8'), await readFile(new URL('../native/android/com/firedragon/priscilla/' + file, import.meta.url), 'utf8'));
    }
    const manifest = await readFile(join(project, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    assert.match(manifest, /android.permission.RECORD_AUDIO/);
    assert.match(manifest, /android.permission.CAMERA/);
    assert.match(manifest, /android.permission.SYSTEM_ALERT_WINDOW/);
    assert.match(manifest, /android.permission.FOREGROUND_SERVICE_SPECIAL_USE/);
    assert.match(manifest, /BubbleOverlayService/);
    assert.match(source, /registerPlugin\(EdenVoicePlugin\.class\)/);
    assert.match(manifest, /android.speech.RecognitionService/);
    assert.match(manifest, /SinVoiceShareActivity/);
    assert.match(manifest, /android:name="ai\.wispr"/);
    assert.match(manifest, /android\.intent\.action\.SEND/);
    assert.match(manifest, /android:mimeType="text\/plain"/);
    await installAndroidAssets(project);
    assert.equal(await readFile(activity, 'utf8'), source, 'repeated sync must not duplicate registration');
    assert.equal(await readFile(join(project, 'android/app/src/main/AndroidManifest.xml'), 'utf8'), manifest, 'repeated sync must not duplicate microphone permissions');
  });
});
test('preserves an existing custom activity while registering before the bridge starts', async () => {
  const source = prefix + 'public class MainActivity extends BridgeActivity {\n public void onCreate(android.os.Bundle state) {\n customSetup();\n super.onCreate(state);\n keepThis();\n }\n}';
  await withActivity(source, async (project, directory, activity) => {
    await installAndroidAssets(project);
    const result = await readFile(activity, 'utf8');
    assert.ok(result.includes('customSetup();')); assert.ok(result.includes('keepThis();'));
    assert.ok(result.indexOf('registerPlugin(EdenAssetsPlugin.class);') < result.indexOf('super.onCreate(state);'));
    assert.ok(result.indexOf('registerPlugin(EdenVoicePlugin.class);') < result.indexOf('super.onCreate(state);'));
    assert.ok(result.indexOf('registerPlugin(EdenCameraPlugin.class);') < result.indexOf('super.onCreate(state);'));
    assert.ok(result.indexOf('registerPlugin(EdenEverywherePlugin.class);') < result.indexOf('super.onCreate(state);'));
    assert.ok(result.indexOf('registerPlugin(EdenKeyboardPlugin.class);') < result.indexOf('super.onCreate(state);'));
    assert.ok(result.indexOf('registerPlugin(EdenInferencePlugin.class);') < result.indexOf('super.onCreate(state);'));
    assert.ok(result.indexOf('registerPlugin(SinVoiceInputPlugin.class);') < result.indexOf('super.onCreate(state);'));
  });
});
test('fails clearly without overwriting an unexpected activity', async () => {
  const source = prefix + 'public class MainActivity extends BridgeActivity { public void onCreate(android.os.Bundle state) { customSetup(); } }';
  await withActivity(source, async (project, directory, activity) => {
    await assert.rejects(installAndroidAssets(project), /Register EdenAssetsPlugin/);
    assert.equal(await readFile(activity, 'utf8'), source);
    await assert.rejects(readFile(join(directory, 'EdenAssetsPlugin.java')), /ENOENT/);
  });
});
