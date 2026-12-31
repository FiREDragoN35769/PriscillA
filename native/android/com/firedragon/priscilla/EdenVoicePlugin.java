package com.firedragon.priscilla;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.Locale;

/** Device-only speech. Never falls back to remote recognition or cloud TTS. */
@CapacitorPlugin(name = "EdenVoice", permissions = {
    @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
})
public class EdenVoicePlugin extends Plugin {
    private SpeechRecognizer recognizer;
    private OfflineSpeech speech;
    private volatile float selectedRate = 1f;
    private volatile float selectedVolume = 0.85f;

    @Override
    public void load() {
        speech = new OfflineSpeech(getContext(), (id, value, error) -> {
            if (!"eden-reply".equals(id)) return;
            if (error) emit("error", value);
            emit("speechComplete", "true");
        });
    }

    private boolean onDeviceRecognitionAvailable() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("speechReady", speech != null && speech.isReady());
        result.put("speechStatus", speech == null ? "Voice engine not started" : speech.status());
        result.put("onDeviceRecognition", onDeviceRecognitionAvailable());
        call.resolve(result);
    }

    /** Only downloaded offline English voice entries; explicitly male-labelled voices are excluded. */
    @PluginMethod
    public void listVoices(PluginCall call) {
        JSObject result = new JSObject();
        try {
            result.put("voices", new org.json.JSONArray(speech == null ? "[]" : speech.voices()));
            result.put("status", speech == null ? "Voice engine not started" : speech.status());
            call.resolve(result);
        } catch (Exception error) { call.reject("Could not list local voices.", error); }
    }

    @PluginMethod
    public void configureVoice(PluginCall call) {
        String name = call.getString("voiceName", "");
        float pitch = call.getFloat("pitch", 1f);
        float rate = call.getFloat("rate", 1f);
        float volume = call.getFloat("volume", 0.85f);
        selectedRate = Math.max(0.6f, Math.min(1.5f, rate));
        selectedVolume = Math.max(0f, Math.min(1f, volume));
        if (speech != null) speech.configure(name, pitch);
        call.resolve();
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "").trim();
        if (text.isEmpty()) { call.resolve(); return; }
        if (speech == null || !speech.isReady()) {
            call.reject(speech == null ? "Voice engine not initialized." : speech.status());
            return;
        }
        if (speech.speak(text, selectedRate, selectedVolume, "eden-reply")) call.resolve();
        else call.reject(speech.status());
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        if (speech != null) speech.stop();
        call.resolve();
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (!onDeviceRecognitionAvailable()) {
            call.reject("No on-device speech recognizer is installed. PriscillA will not use cloud recognition.");
            return;
        }
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermission");
            return;
        }
        beginListening(call);
    }

    @PermissionCallback
    private void microphonePermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) beginListening(call);
        else call.reject("Microphone permission was not granted.");
    }

    private void emit(String name, String value) {
        JSObject event = new JSObject();
        event.put(name, value);
        notifyListeners("voiceEvent", event);
    }

    private void closeRecognition() {
        if (recognizer != null) {
            recognizer.cancel();
            recognizer.destroy();
            recognizer = null;
        }
    }

    private void beginListening(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                closeRecognition();
                recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) { emit("state", "listening"); }
                    @Override public void onBeginningOfSpeech() { emit("state", "hearing"); }
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() { emit("state", "processing"); }
                    @Override public void onError(int error) {
                        if (error == SpeechRecognizer.ERROR_NO_MATCH ||
                            error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                            emit("noMatch", "true");
                        } else emit("error", "On-device transcription failed (code " + error + ").");
                        emit("state", "idle");
                        closeRecognition();
                    }
                    @Override public void onResults(Bundle results) {
                        ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (matches != null && !matches.isEmpty()) emit("transcript", matches.get(0));
                        emit("state", "idle");
                        closeRecognition();
                    }
                    @Override public void onPartialResults(Bundle results) {}
                    @Override public void onEvent(int eventType, Bundle params) {}
                });
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
                recognizer.startListening(intent);
                call.resolve();
            } catch (Exception error) {
                closeRecognition();
                call.reject("Could not start on-device microphone.", error);
            }
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            closeRecognition();
            emit("state", "idle");
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        closeRecognition();
        if (speech != null) { speech.close(); speech = null; }
        super.handleOnDestroy();
    }
}
