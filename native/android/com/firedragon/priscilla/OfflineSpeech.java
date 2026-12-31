package com.firedragon.priscilla;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** Owns the phone's offline speech engines independently of chat generation. */
final class OfflineSpeech {
    interface Result { void send(String id, String value, boolean error); }
    private final Context context;
    private final Result result;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Set<String> triedEngines = new LinkedHashSet<>();
    private final List<String> engines = new ArrayList<>();
    private TextToSpeech speech;
    private int generation;
    private volatile boolean ready, starting, closed;
    private volatile String status = "Starting Android voice", voices = "[]", preferredName = "";
    private volatile float pitch = 1f;

    OfflineSpeech(Context context, Result result) {
        this.context = context;
        this.result = result;
        retry();
    }

    String status() { return status; }
    boolean isReady() { return ready; }
    String voices() { return voices; }

    void configure(String name, float pitch) {
        preferredName = name == null ? "" : name;
        this.pitch = Math.max(.5f, Math.min(2f, pitch));
    }

    void retry() {
        main.post(() -> {
            if (closed || ready || starting) return;
            triedEngines.clear();
            engines.clear();
            startEngine(null);
        });
    }

    private void startEngine(String engine) {
        ready = false; starting = true; voices = "[]";
        status = "Starting Android voice";
        final int attempt = ++generation;
        if (speech != null) { try { speech.shutdown(); } catch (Throwable ignored) {} speech = null; }
        if (engine != null) triedEngines.add(engine);
        try {
            // Always enqueue initialization: some engines call back from their constructor.
            speech = new TextToSpeech(context, code -> main.post(() -> initialize(attempt, code)), engine);
            String defaultEngine = speech.getDefaultEngine();
            if (engine == null && defaultEngine != null) triedEngines.add(defaultEngine);
            List<TextToSpeech.EngineInfo> installed = speech.getEngines();
            if (installed != null) for (TextToSpeech.EngineInfo item : installed)
                if (item.name != null && !engines.contains(item.name)) engines.add(item.name);
            speech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { finish(attempt, id, "done", false); }
                @Override public void onError(String id) { finish(attempt, id, "Speech output failed", true); }
                @Override public void onError(String id, int code) { finish(attempt, id, "Android speech error " + code, true); }
                @Override public void onStop(String id, boolean interrupted) { finish(attempt, id, "stopped", false); }
            });
            main.postDelayed(() -> {
                if (!closed && attempt == generation && starting) tryNextEngine("Android voice engine timed out");
            }, 4000);
        } catch (Throwable error) { tryNextEngine(message(error)); }
    }

    private void initialize(int attempt, int code) {
        if (closed || attempt != generation || !starting) return;
        if (code != TextToSpeech.SUCCESS || speech == null) {
            tryNextEngine("Android voice engine could not start");
            return;
        }
        try {
            speech.setLanguage(Locale.US);
            JSONArray installed = new JSONArray();
            for (Voice voice : candidates()) {
                JSONObject item = new JSONObject();
                item.put("name", voice.getName()); item.put("lang", voice.getLocale().toLanguageTag());
                installed.put(item);
            }
            if (!selectVoice()) { tryNextEngine("No installed offline English voice"); return; }
            voices = installed.toString();
            status = "Offline Android voice ready";
            starting = false; ready = true;
        } catch (Throwable error) { tryNextEngine(message(error)); }
    }

    private void tryNextEngine(String reason) {
        for (String engine : engines) if (!triedEngines.contains(engine)) { startEngine(engine); return; }
        starting = false; ready = false; voices = "[]";
        status = reason;
    }

    private static boolean explicitlyMale(String name) {
        if (name == null) return false;
        String value = name.toLowerCase(Locale.ROOT);
        if (value.contains("female")) return false;
        return value.contains("male") || value.contains("masculine") ||
            value.contains("david") || value.contains("daniel") ||
            value.contains("george") || value.contains("thomas") ||
            value.contains("ryan") || value.contains("guy");
    }

    private static boolean offlineEnglish(Voice voice) {
        return voice != null && voice.getLocale() != null && !voice.isNetworkConnectionRequired()
            && !explicitlyMale(voice.getName())
            && "en".equals(voice.getLocale().getLanguage())
            && (voice.getFeatures() == null || !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
    }

    private List<Voice> candidates() {
        List<Voice> candidates = new ArrayList<>();
        Set<Voice> available = speech.getVoices();
        if (available != null) for (Voice voice : available) if (offlineEnglish(voice)) candidates.add(voice);
        Voice current = speech.getVoice();
        if (offlineEnglish(current) && !candidates.contains(current)) candidates.add(current);
        Voice fallback = speech.getDefaultVoice();
        if (offlineEnglish(fallback) && !candidates.contains(fallback)) candidates.add(fallback);
        candidates.sort((a, b) -> Integer.compare(priority(a), priority(b)));
        return candidates;
    }

    private int priority(Voice voice) {
        if (voice.getName().equals(preferredName)) return 0;
        return "US".equals(voice.getLocale().getCountry()) ? 1 : 2;
    }

    private boolean selectVoice() {
        for (Voice voice : candidates()) {
            try { if (speech.setVoice(voice) == TextToSpeech.SUCCESS) return true; }
            catch (Throwable ignored) { /* Try the next downloaded voice. */ }
        }
        return false;
    }

    boolean speak(String text, float rate, float volume, String id) {
        if (closed || !ready || text == null || text.trim().isEmpty()) return false;
        final int attempt = generation;
        main.post(() -> {
            if (closed || attempt != generation) return;
            try {
                if (!selectVoice()) { result.send(id, "No installed offline English voice", true); return; }
                speech.setPitch(pitch);
                speech.setSpeechRate(Math.max(.5f, Math.min(1.5f, rate)));
                android.os.Bundle params = new android.os.Bundle();
                params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, volume)));
                if (speech.speak(text, TextToSpeech.QUEUE_FLUSH, params, id) == TextToSpeech.ERROR)
                    result.send(id, "Speech output failed", true);
            } catch (Throwable error) { result.send(id, message(error), true); }
        });
        return true;
    }

    private void finish(int attempt, String id, String value, boolean error) {
        main.post(() -> { if (!closed && attempt == generation) result.send(id, value, error); });
    }

    void stop() { main.post(() -> { if (speech != null) try { speech.stop(); } catch (Throwable ignored) {} }); }

    void close() {
        closed = true; ready = false;
        main.post(() -> {
            generation++;
            if (speech != null) { try { speech.stop(); speech.shutdown(); } catch (Throwable ignored) {} speech = null; }
        });
    }

    private static String message(Throwable error) {
        String value = error.getMessage();
        return value == null || value.trim().isEmpty() ? "Android speech output failed" : value;
    }
}
