import { installPriscillAIcon, usePriscillAIcon } from "./priscilla-icon.mjs";
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export async function installAndroidAssets(project = repository) {
  const packagePath = 'com/firedragon/priscilla';
  const directory = join(project, 'android/app/src/main/java', packagePath);
  const activity = join(directory, 'MainActivity.java');
  let source = await readFile(activity, 'utf8');
  if (!/package\s+com\.firedragon\.priscilla\s*;/.test(source) || !/extends\s+BridgeActivity\b/.test(source)) {
    throw new Error('Unexpected Android activity; folder access was not installed.');
  }
  const registration = 'registerPlugin(EdenAssetsPlugin.class);';
  if (!source.includes(registration)) {
    if (/\bonCreate\s*\(/.test(source)) {
      const parentCall = /super\.onCreate\(\s*\w+\s*\);/;
      if (!parentCall.test(source)) throw new Error('Register EdenAssetsPlugin before super.onCreate in MainActivity.');
      source = source.replace(parentCall, match => `${registration}\n        ${match}`);
    } else {
      const close = source.lastIndexOf('}');
      if (close < 0) throw new Error('Android activity is incomplete.');
      source = `${source.slice(0, close)}\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        ${registration}\n        super.onCreate(savedInstanceState);\n    }\n${source.slice(close)}`;
    }
  }
  const voiceRegistration = 'registerPlugin(EdenVoicePlugin.class);';
  if (!source.includes(voiceRegistration)) {
    const parentCall = /super\.onCreate\(\s*\w+\s*\);/;
    if (!parentCall.test(source)) throw new Error('Register EdenVoicePlugin before super.onCreate in MainActivity.');
    source = source.replace(parentCall, match => voiceRegistration + '\n        ' + match);
  }
  const everywhereRegistration = 'registerPlugin(EdenEverywherePlugin.class);';
  if (!source.includes(everywhereRegistration)) {
    const parentCall = /super\.onCreate\(\s*\w+\s*\);/;
    if (!parentCall.test(source)) throw new Error('Register EdenEverywherePlugin before super.onCreate.');
    source = source.replace(parentCall, match => everywhereRegistration + '\n        ' + match);
  }
  const cameraRegistration = 'registerPlugin(EdenCameraPlugin.class);';
  if (!source.includes(cameraRegistration)) {
    const parentCall = /super\.onCreate\(\s*\w+\s*\);/;
    if (!parentCall.test(source)) throw new Error('Register EdenCameraPlugin before super.onCreate in MainActivity.');
    source = source.replace(parentCall, match => cameraRegistration + '\n        ' + match);
  }
  for (const name of ['EdenKeyboardPlugin', 'EdenInferencePlugin']) {
    const registration = 'registerPlugin(' + name + '.class);';
    if (!source.includes(registration)) {
      const parentCall = /super\.onCreate\(\s*\w+\s*\);/;
      if (!parentCall.test(source)) throw new Error('Register ' + name + ' before super.onCreate in MainActivity.');
      source = source.replace(parentCall, match => registration + '\n        ' + match);
    }
  }
  const voiceInputRegistration = 'registerPlugin(SinVoiceInputPlugin.class);';
  if (!source.includes(voiceInputRegistration)) {
    const parentCall = /super\.onCreate\(\s*\w+\s*\);/;
    if (!parentCall.test(source)) throw new Error('Register SinVoiceInputPlugin before super.onCreate in MainActivity.');
    source = source.replace(parentCall, match => voiceInputRegistration + '\n        ' + match);
  }
  await mkdir(directory, { recursive: true });
  for (const file of ['EdenAssetsPlugin.java', 'EdenVoicePlugin.java', 'EdenCameraPlugin.java', 'EdenKeyboardPlugin.java', 'EdenInferencePlugin.java', 'EdenEverywherePlugin.java', 'BubbleOverlayService.java', 'OfflineSpeech.java', 'GlbImport.java', 'SinVoiceInputPlugin.java', 'SinVoiceShareActivity.java']) {
    await copyFile(join(repository, 'native/android', packagePath, file), join(directory, file));
  }
  // Install the reusable SIN native GGUF engine into EdeN's Android project.
  const inference = join(repository, 'native/inference');
  const javaDir = join(project, 'android/app/src/main/java/com/sin/ai');
  const cppDir = join(project, 'android/app/src/main/cpp');
  await mkdir(javaDir, { recursive: true });
  await mkdir(cppDir, { recursive: true });
  for (const file of ['LocalInferenceBridge.java', 'ModelDownloadService.java']) {
    await copyFile(join(inference, file), join(javaDir, file));
  }
  for (const file of ['CMakeLists.txt', 'sin_inference.cpp', 'sin_chat_prompt.h']) {
    await copyFile(join(inference, file), join(cppDir, file));
  }
  if (!source.includes('SINLocalInference')) {
    source = source.replace(/super\.onCreate\(\s*\w+\s*\);/, match => `${match}
        this.edenInference = new com.sin.ai.LocalInferenceBridge(this);
        getBridge().getWebView().addJavascriptInterface(new InferenceJsBridge(edenInference), "SINLocalInference");
        edenInference.prepare();`);
    source = source.replace(/}\s*$/, `
    private com.sin.ai.LocalInferenceBridge edenInference;
    public com.sin.ai.LocalInferenceBridge getEdenInference() { return edenInference; }

    public static final class InferenceJsBridge {
        private final com.sin.ai.LocalInferenceBridge engine;
        InferenceJsBridge(com.sin.ai.LocalInferenceBridge engine) { this.engine = engine; }
        @android.webkit.JavascriptInterface public boolean isAvailable() { return engine.isAvailable(); }
        @android.webkit.JavascriptInterface public String status() { return engine.status(); }
        @android.webkit.JavascriptInterface public String modelName() { return engine.modelName(); }
        @android.webkit.JavascriptInterface public boolean isNativeLoaded() { return engine.isNativeLoaded(); }
        @android.webkit.JavascriptInterface public int modelLoadProgress() { return engine.modelLoadProgress(); }
        @android.webkit.JavascriptInterface public String prepare() { return engine.prepare(); }
        @android.webkit.JavascriptInterface public String generateChat(String messages) { return engine.generateChat(messages); }
        @android.webkit.JavascriptInterface public boolean visionAvailable() { return engine.visionAvailable(); }
        @android.webkit.JavascriptInterface public String prepareVision() { return engine.prepareVision(); }
        @android.webkit.JavascriptInterface public String describeImage(String jpegBase64, String prompt) { return engine.describeImage(jpegBase64, prompt); }
    }
}`);
  }
  // Upgrade a previously generated activity without duplicating its bridge.
  if (source.includes('SINLocalInference') && !source.includes('getEdenInference()')) {
    source = source.replace('com.sin.ai.LocalInferenceBridge inference = new com.sin.ai.LocalInferenceBridge(this);',
      'this.edenInference = new com.sin.ai.LocalInferenceBridge(this);');
    source = source.replace('new InferenceJsBridge(inference)', 'new InferenceJsBridge(edenInference)');
    source = source.replace('inference.prepare();', 'edenInference.prepare();');
    source = source.replace('public static final class InferenceJsBridge {',
      'private com.sin.ai.LocalInferenceBridge edenInference;\n    public com.sin.ai.LocalInferenceBridge getEdenInference() { return edenInference; }\n    public static final class InferenceJsBridge {');
  }
  // Add model load progress to an already generated JS bridge.
  if (source.includes('SINLocalInference') && !source.includes('modelLoadProgress()')) {
    source = source.replace('@android.webkit.JavascriptInterface public boolean isNativeLoaded() { return engine.isNativeLoaded(); }',
      '@android.webkit.JavascriptInterface public boolean isNativeLoaded() { return engine.isNativeLoaded(); }\n        @android.webkit.JavascriptInterface public int modelLoadProgress() { return engine.modelLoadProgress(); }');
  }
  const gradleFile = join(project, 'android/app/build.gradle');
  let gradle = await readFile(gradleFile, 'utf8');
  if (!gradle.includes('src/main/cpp/CMakeLists.txt')) {
    gradle += `
android {
    defaultConfig {
        externalNativeBuild { cmake { cppFlags "-std=c++17" } }
        ndk { abiFilters 'arm64-v8a' }
    }
    externalNativeBuild { cmake { path file('src/main/cpp/CMakeLists.txt') } }
}
`;
    await writeFile(gradleFile, gradle);
  }
  const manifestFile = join(project, 'android/app/src/main/AndroidManifest.xml');
  await installPriscillAIcon(project);
  let manifest = usePriscillAIcon(await readFile(manifestFile, 'utf8'));
  if (!manifest.includes('android.permission.MANAGE_EXTERNAL_STORAGE')) {
    manifest = manifest.replace('<application', '<uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />\n    <application');
    await writeFile(manifestFile, manifest);
  }
  // Broad Android media access for EdeN's user-approved photo, video and model workflows.
  // On Android 13+, these are runtime choices, not automatic grants. Files opened
  // through the Storage Access Framework remain available without them.
  for (const permission of [
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO',
    'android.permission.READ_MEDIA_AUDIO',
    'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.WAKE_LOCK'
  ]) {
    if (!manifest.includes(permission)) {
      manifest = manifest.replace('<application', '<uses-permission android:name="' + permission + '" />\n    <application');
    }
  }
  if (!manifest.includes('android.permission.READ_EXTERNAL_STORAGE')) {
    manifest = manifest.replace('<application',
      '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />\n    <application');
  }
  if (!manifest.includes('android.permission.CAMERA')) {
    manifest = manifest.replace('<application', '<uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera.any" android:required="false" />\n    <application');
  }
  if (!manifest.includes('android.permission.RECORD_AUDIO')) {
    manifest = manifest.replace('<application', '<uses-permission android:name="android.permission.RECORD_AUDIO" />\n    <application');
  }
  if (!manifest.includes('android.speech.RecognitionService')) {
    manifest = manifest.replace('<application', '<queries><intent><action android:name="android.speech.RecognitionService" /></intent><intent><action android:name="android.intent.action.TTS_SERVICE" /></intent></queries>\n    <application');
  }
  // SIN voice input: let the owner open Wispr Flow if it is installed. No cloud service is used.
  if (!manifest.includes('android:name="ai.wispr"')) {
    const wisprQueries = ['ai.wispr', 'ai.wispr.flow', 'ai.wispr.android', 'com.wispr', 'com.wispr.flow', 'com.wisprflow', 'com.wisprflow.android']
      .map(name => '<package android:name="' + name + '" />').join('');
    if (manifest.includes('<queries>')) manifest = manifest.replace('<queries>', '<queries>' + wisprQueries);
    else manifest = manifest.replace('<application', '<queries>' + wisprQueries + '</queries>\n    <application');
  }
  // Floating bubbles require opt-in Android overlay permission, never silent screen capture.
  for (const permission of [
    'android.permission.SYSTEM_ALERT_WINDOW',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_SPECIAL_USE'
  ]) {
    if (!manifest.includes(permission)) {
      manifest = manifest.replace('<application', '<uses-permission android:name="' + permission + '" />\n    <application');
    }
  }
  if (!manifest.includes('BubbleOverlayService')) {
    const service = '<service android:name=".BubbleOverlayService" android:exported="false" android:foregroundServiceType="specialUse"><property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Floating assistant bubble enabled by the user" /></service>';
    // A fresh generated manifest may contain a self-closing <application />.
    if (/<application\b[^>]*\/\s*>/.test(manifest)) {
      manifest = manifest.replace(/<application\b([^>]*?)\/\s*>/, (_, attrs) =>
        '<application' + attrs + '>' + service + '</application>');
    } else if (manifest.includes('</application>')) {
      manifest = manifest.replace('</application>', service + '\n    </application>');
    } else {
      throw new Error('Cannot register BubbleOverlayService: Android manifest has no application tag.');
    }
  }
  // SIN voice input: user-triggered share target for dictated text. Text stays on the phone.
  if (!manifest.includes('SinVoiceShareActivity')) {
    const shareActivity = '<activity android:name=".SinVoiceShareActivity" android:exported="true" android:excludeFromRecents="true" android:theme="@android:style/Theme.Translucent.NoTitleBar"><intent-filter><action android:name="android.intent.action.SEND" /><category android:name="android.intent.category.DEFAULT" /><data android:mimeType="text/plain" /></intent-filter></activity>';
    if (/<application\b[^>]*\/\s*>/.test(manifest)) {
      manifest = manifest.replace(/<application\b([^>]*?)\/\s*>/, (_, attrs) =>
        '<application' + attrs + '>' + shareActivity + '</application>');
    } else if (manifest.includes('</application>')) {
      manifest = manifest.replace('</application>', shareActivity + '\n    </application>');
    } else {
      throw new Error('Cannot register SinVoiceShareActivity: Android manifest has no application tag.');
    }
  }
  // Resize EdeN's viewport with the Android keyboard, without moving her 3D model.
  manifest = manifest.replace(/<activity\b[^>]*android:name=["'][^"']*MainActivity["'][^>]*>/g, activity =>
    activity.includes('android:windowSoftInputMode')
      ? activity.replace(/android:windowSoftInputMode=["'][^"']*["']/, 'android:windowSoftInputMode="adjustResize"')
      : activity.replace(/>$/, ' android:windowSoftInputMode="adjustResize">'));
  await writeFile(manifestFile, manifest);
  await writeFile(activity, source);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await installAndroidAssets();
  console.log('EdeN Android folder access installed.');
}
