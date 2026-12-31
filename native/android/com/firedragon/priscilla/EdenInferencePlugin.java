package com.firedragon.priscilla;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.sin.ai.LocalInferenceBridge;

/** Run offline decoding asynchronously, leaving the chat UI responsive. */
@CapacitorPlugin(name = "EdenInference")
public class EdenInferencePlugin extends Plugin {
    // Camera screens poll status frequently. Attempt a missing vision projector
    // at most once per minute so a failed load does not drain the phone.
    private long lastVisionAttemptMs = 0L;
    private String lastVisionMessage = "Waiting for the local vision model.";

    private synchronized String ensureVisionReady(LocalInferenceBridge engine) {
        if (engine == null) return "Native AI is not installed.";
        if (!engine.isAvailable()) return engine.status();
        if (engine.visionAvailable()) return "Offline vision ready.";
        long now = android.os.SystemClock.elapsedRealtime();
        if (lastVisionAttemptMs == 0L || now - lastVisionAttemptMs >= 60_000L) {
            lastVisionAttemptMs = now;
            // The GGUF text model and matching mmproj must already be local.
            // This call loads neither a cloud API nor a network dependency.
            lastVisionMessage = engine.prepareVision();
        }
        return engine.visionAvailable() ? "Offline vision ready." : lastVisionMessage;
    }

    @PluginMethod
    public void visionStatus(PluginCall call) {
        new Thread(() -> {
            try {
                LocalInferenceBridge engine = getEngine();
                JSObject result = new JSObject();
                String message = ensureVisionReady(engine);
                result.put("available", engine != null && engine.visionAvailable());
                result.put("message", message);
                call.resolve(result);
            } catch (Exception error) { call.reject("Could not check PriscillA vision: " + error.getMessage(), error); }
        }, "PriscillA-Vision-Status").start();
    }

    @PluginMethod
    public void describeImage(PluginCall call) {
        String base64 = call.getString("base64");
        String prompt = call.getString("prompt");
        if (base64 == null || base64.isEmpty() || base64.length() > 1800000) {
            call.reject("Choose a smaller camera frame for PriscillA to assess.");
            return;
        }
        new Thread(() -> {
            try {
                LocalInferenceBridge engine = getEngine();
                if (engine == null || !engine.visionAvailable()) {
                    call.reject("PriscillA's local vision model is not available.");
                    return;
                }
                JSObject result = new JSObject();
                result.put("description", engine.describeImage(base64,
                        prompt == null ? "Describe only visible details." : prompt));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("PriscillA couldn't assess the camera frame: " + error.getMessage(), error);
            }
        }, "PriscillA-Vision-Inference").start();
    }

    private LocalInferenceBridge getEngine() {
        android.app.Activity activity = getActivity();
        return activity instanceof MainActivity ?
                ((MainActivity) activity).getEdenInference() : null;
    }

    @PluginMethod
    public void generateChat(PluginCall call) {
        String messages = call.getString("messages");
        if (messages == null) { call.reject("Chat message required."); return; }
        new Thread(() -> {
            try {
                if (!(getActivity() instanceof MainActivity)) {
                    call.reject("PriscillA's Android activity is unavailable.");
                    return;
                }
                LocalInferenceBridge engine = ((MainActivity) getActivity()).getEdenInference();
                if (engine == null || !engine.isAvailable()) {
                    call.reject(engine == null ? "Native inference not installed." : engine.status());
                    return;
                }
                JSObject answer = new JSObject();
                answer.put("text", engine.generateChat(messages));
                call.resolve(answer);
            } catch (Exception error) {
                call.reject("Local AI generation failed: " + error.getMessage(), error);
            }
        }, "PriscillA-Chat-Inference").start();
    }

    private static final int MAX_MEMORY_BYTES = 2 * 1024 * 1024;

    private android.util.AtomicFile assistantMemory() throws java.io.IOException {
        java.io.File downloads = android.os.Environment.getExternalStoragePublicDirectory(
                android.os.Environment.DIRECTORY_DOWNLOADS);
        java.io.File folder = new java.io.File(downloads, "PriscillA");
        if (!folder.isDirectory()) {
            throw new java.io.IOException("Could not read Download/PriscillA. Check Android file access and the folder name.");
        }
        return new android.util.AtomicFile(new java.io.File(folder, "assistant-memory-v1.json"));
    }

    private String readMemory(android.util.AtomicFile memory) throws java.io.IOException {
        if (memory.getBaseFile().length() > MAX_MEMORY_BYTES) {
            throw new java.io.IOException("The memory file exceeds 2 MB.");
        }
        try {
            return new String(memory.readFully(), java.nio.charset.StandardCharsets.UTF_8);
        } catch (java.io.FileNotFoundException error) {
            if (memory.getBaseFile().exists()) throw error;
            return "";
        }
    }

    @PluginMethod
    public synchronized void readAssistantMemory(PluginCall call) {
        try {
            call.resolve(new JSObject().put("text", readMemory(assistantMemory())));
        } catch (Exception error) {
            call.reject("Could not read assistant memory: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public synchronized void writeAssistantMemory(PluginCall call) {
        try {
            android.util.AtomicFile memory = assistantMemory();
            String text = call.getString("text", "");
            byte[] bytes = text.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            if (bytes.length > MAX_MEMORY_BYTES) throw new java.io.IOException("The memory file exceeds 2 MB.");
            new org.json.JSONArray(text);
            if (!readMemory(memory).equals(call.getString("previous", ""))) {
                throw new java.io.IOException("The folder memory changed. Both copies were preserved.");
            }
            java.io.FileOutputStream output = memory.startWrite();
            try {
                output.write(bytes);
                memory.finishWrite(output);
            } catch (Exception error) {
                memory.failWrite(output);
                throw error;
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not save assistant memory: " + error.getMessage(), error);
        }
    }
}
