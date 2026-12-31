package com.sin.ai;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import java.io.File;
import android.util.Base64;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

public final class LocalInferenceBridge {
    private final AtomicBoolean available = new AtomicBoolean(false);
    private final AtomicBoolean nativeLoaded = new AtomicBoolean(false);
    private final AtomicBoolean visionReady = new AtomicBoolean(false);
    private final Context context;
    private volatile String status = "PriscillA native runtime loading...";
    private volatile boolean preparing = false;
    private volatile File loadedModelFile;
    private volatile String loadedModelName = "Existing GGUF";

    public LocalInferenceBridge(Context context) {
        this.context = context.getApplicationContext();
        try {
            System.loadLibrary("sin_inference");
            nativeLoaded.set(true);
            File ready = findReadyModel();
            if (ready != null) {
                loadedModelName = ready.getName();
                status = "PriscillA found phone-sized GGUF; ready to load";
            } else if (!ModelDownloadService.canScanPublicDownloads()) {
                status = "PriscillA needs Files access once to use the GGUF already in Downloads";
            } else {
                status = "PriscillA native runtime ready; phone-sized GGUF not found yet";
            }
        } catch (Throwable e) {
            status = "PriscillA native runtime unavailable: " + e.getClass().getSimpleName();
        }
    }

    @JavascriptInterface public boolean isAvailable() { return available.get(); }
    @JavascriptInterface public boolean isNativeLoaded() { return nativeLoaded.get(); }
    @JavascriptInterface public String status() { return status; }
    @JavascriptInterface public void cancelGeneration() { if (nativeLoaded.get()) nativeCancelGeneration(); }
    @JavascriptInterface public String generationStatus() { return nativeLoaded.get() ? nativeGenerationStatus() : "idle|0"; }
    @JavascriptInterface public int modelLoadProgress() { return nativeLoaded.get() ? nativeModelLoadProgress() : 0; }
    @JavascriptInterface public String modelName() { return loadedModelName; }

    @JavascriptInterface
    public synchronized String prepare() {
        if (available.get()) return status = "PriscillA local AI ready · " + loadedModelName;
        if (!nativeLoaded.get()) return status;
        if (preparing) return status();
        preparing = true;
        new Thread(this::prepareWorker, "SIN-Model-Loader").start();
        return status();
    }

    private void prepareWorker() {
        try {
            File model = findReadyModel();
            if (model == null && !ModelDownloadService.canScanPublicDownloads()) {
                status = "Allow PriscillA file access so I can use the GGUF already in Downloads";
                requestAllFilesAccess();
                long deadline = System.currentTimeMillis() + 10 * 60 * 1000L;
                while (!ModelDownloadService.canScanPublicDownloads() && System.currentTimeMillis() < deadline) {
                    Thread.sleep(750L);
                }
                if (!ModelDownloadService.canScanPublicDownloads()) {
                    throw new IllegalStateException("Files access was not granted; PriscillA did not start another model download.");
                }
                status = "Searching Downloads for PriscillA's phone-sized GGUF...";
                model = findReadyModel();
            }
            if (model == null) {
                throw new IllegalStateException("PriscillA's phone-sized GGUF was not found. Larger desktop models are ignored on Android.");
            }
            if (!ModelDownloadService.validModelFile(model)) throw new IllegalStateException("Model file is not a valid phone-sized GGUF file.");
            loadedModelName = model.getName();
            status = "Loading " + loadedModelName + "...";
            if (!nativeLoadModel(model.getAbsolutePath())) throw new IllegalStateException("Native model engine could not load the GGUF on this device.");
            loadedModelFile = model;
            available.set(true);
            status = "PriscillA local AI ready · " + loadedModelName;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            available.set(false);
            status = "PriscillA local model loading paused";
        } catch (Throwable e) {
            available.set(false);
            String message = e.getMessage();
            status = "PriscillA local model error: " + (message == null ? e.getClass().getSimpleName() : message);
        } finally {
            preparing = false;
        }
    }

    private void requestAllFilesAccess() {
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        } catch (Throwable first) {
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            } catch (Throwable ignored) {}
        }
    }

    private File findReadyModel() {
        return ModelDownloadService.findExistingModel(context);
    }

    @JavascriptInterface public boolean visionAvailable() { return nativeLoaded.get() && visionReady.get(); }

    private File findVisionProjector() {
        if (ModelDownloadService.canScanPublicDownloads()) {
            File shared = findProjector(ModelDownloadService.sharedModelDirectory(), 2);
            if (shared != null) return shared;
            File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            File garden = findProjector(new File(downloads, "GardeN of EdeN"), 4);
            if (garden != null) return garden;
            File legacyGarden = findProjector(new File(downloads, "EdeN"), 4);
            if (legacyGarden != null) return legacyGarden;
        }
        File internal = findProjector(context.getFilesDir(), 2);
        if (internal != null) return internal;
        File[] appDirs = context.getExternalFilesDirs(null);
        if (appDirs != null) for (File dir : appDirs) {
            File found = findProjector(dir, 3);
            if (found != null) return found;
        }
        if (!ModelDownloadService.canScanPublicDownloads()) return null;
        File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        return findProjector(downloads, 4);
    }

    private File findProjector(File dir, int depth) {
        if (dir == null || depth < 0 || !dir.exists()) return null;
        File[] files;
        try { files = dir.listFiles(); } catch (Throwable ignored) { return null; }
        if (files == null) return null;
        for (File file : files) {
            if (file == null || !file.isFile()) continue;
            String name = file.getName().toLowerCase();
            if (name.equals("mmproj-qwen3.5-2b-uncensored-hauhaucs-aggressive-f16.gguf")) return file;
        }
        if (depth > 0) for (File file : files) if (file != null && file.isDirectory()) {
            File found = findProjector(file, depth - 1);
            if (found != null) return found;
        }
        return null;
    }

    @JavascriptInterface public String prepareVision() {
        if (!nativeLoaded.get()) return "PriscillA native runtime unavailable";
        if (visionAvailable()) return "PriscillA vision ready";
        File visionModel = loadedModelFile;
        if (visionModel == null) return "PriscillA chat model is not loaded";
        String visionName = visionModel.getName().toLowerCase();
        boolean compatible2b = visionName.equals(ModelDownloadService.MODEL_NAME.toLowerCase())
            || (visionName.contains("qwen3.5") && visionName.contains("2b"));
        if (!compatible2b) return "PriscillA vision projector is only compatible with the Qwen3.5 2B model; text chat remains available";
        File projector = findVisionProjector();
        if (projector == null) return "PriscillA Qwen3.5 2B vision projector not found";
        boolean ready = nativeLoadVision(visionModel.getAbsolutePath(), projector.getAbsolutePath());
        visionReady.set(ready);
        return ready ? "PriscillA vision ready" : "PriscillA Qwen3.5 vision could not be loaded";
    }

    @JavascriptInterface public String describeImage(String base64Image, String question) {
        if (!available.get()) throw new IllegalStateException(status());
        if (!visionAvailable()) throw new IllegalStateException("PriscillA vision is not ready.");
        if (base64Image == null || base64Image.trim().isEmpty()) throw new IllegalArgumentException("Image is empty.");
        String payload = base64Image;
        int comma = payload.indexOf(',');
        if (payload.startsWith("data:") && comma >= 0) payload = payload.substring(comma + 1);
        byte[] bytes = Base64.decode(payload, Base64.DEFAULT);
        return nativeDescribeImage(bytes, question == null ? "" : question);
    }

    @JavascriptInterface public String generate(String prompt) {
        if (!available.get()) throw new IllegalStateException(status());
        return nativeGenerate(prompt == null ? "" : prompt);
    }

    @JavascriptInterface public String generateChat(String messagesJson) {
        if (!available.get()) throw new IllegalStateException(status());
        try {
            JSONArray messages = new JSONArray(messagesJson == null ? "[]" : messagesJson);
            int count = Math.min(messages.length(), 16);
            if (count == 0) throw new IllegalArgumentException("Chat has no messages.");
            String[] roles = new String[count];
            String[] contents = new String[count];
            int sourceOffset = messages.length() - count;
            for (int i = 0; i < count; i++) {
                JSONObject message = messages.optJSONObject(sourceOffset + i);
                String role = message == null ? "user" : message.optString("role", "user");
                if (!role.equals("system") && !role.equals("user") && !role.equals("assistant")) role = "user";
                roles[i] = role;
                contents[i] = message == null ? "" : message.optString("content", "");
            }
            return nativeGenerateChat(roles, contents);
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Throwable e) {
            throw new IllegalArgumentException("Chat messages could not be read.", e);
        }
    }

    public void close() {
        if (nativeLoaded.getAndSet(false)) nativeUnload();
        visionReady.set(false);
        available.set(false);
    }

    private static native boolean nativeLoadModel(String path);
    private static native String nativeGenerate(String prompt);
    private static native String nativeGenerateChat(String[] roles, String[] contents);
    private static native void nativeUnload();
    private static native void nativeCancelGeneration();
    private static native String nativeGenerationStatus();
    private static native int nativeModelLoadProgress();
    private static native boolean nativeLoadVision(String visionModelPath, String projectorPath);
    private static native boolean nativeVisionAvailable();
    private static native String nativeDescribeImage(byte[] imageBytes, String question);
}
