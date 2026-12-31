package com.firedragon.priscilla;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.provider.Settings;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * SIN_CORE shared voice-input bridge. It only reads the Android input-method
 * state and opens system screens. It never records audio, never reads the
 * clipboard, never replaces the keyboard and never sends data over a network.
 * Wispr Flow transcriptions arrive through normal text input or a user share.
 */
@CapacitorPlugin(name = "SinVoiceInput")
public class SinVoiceInputPlugin extends Plugin {
    private static final String[] WISPR_PACKAGES = {
        "ai.wispr", "ai.wispr.flow", "ai.wispr.android",
        "com.wispr", "com.wispr.flow", "com.wisprflow", "com.wisprflow.android"
    };
    private static final Object SHARED_LOCK = new Object();
    private static String pendingSharedText = "";

    /** Called by the user-triggered share target. Text stays in memory on this phone. */
    public static void offerSharedText(String text) {
        if (text == null) return;
        String clean = text.replace("\r\n", "\n").replace('\r', '\n').trim();
        if (clean.isEmpty()) return;
        synchronized (SHARED_LOCK) {
            pendingSharedText = pendingSharedText.isEmpty() ? clean : pendingSharedText + "\n" + clean;
        }
    }

    private static boolean isWisprIdentifier(String value) {
        String lower = String.valueOf(value == null ? "" : value).toLowerCase(Locale.ROOT);
        if (lower.isEmpty()) return false;
        for (String candidate : WISPR_PACKAGES) {
            if (lower.equals(candidate) || lower.startsWith(candidate + "/")) return true;
        }
        return lower.contains("wispr");
    }

    private boolean isWisprMethod(InputMethodInfo info) {
        if (info == null) return false;
        String packageName = String.valueOf(info.getPackageName()).toLowerCase(Locale.ROOT);
        String id = String.valueOf(info.getId()).toLowerCase(Locale.ROOT);
        if (isWisprIdentifier(packageName) || isWisprIdentifier(id)) return true;
        try {
            CharSequence label = info.loadLabel(getContext().getPackageManager());
            if (label != null && label.toString().toLowerCase(Locale.ROOT).contains("wispr")) return true;
        } catch (Exception ignored) { /* label is optional */ }
        return false;
    }

    private InputMethodManager inputMethods() {
        return (InputMethodManager) getContext().getSystemService(Context.INPUT_METHOD_SERVICE);
    }

    private String activeKeyboardId() {
        try {
            String active = Settings.Secure.getString(
                getContext().getContentResolver(), Settings.Secure.DEFAULT_INPUT_METHOD);
            return active == null ? "" : active;
        } catch (Exception ignored) {
            return "";
        }
    }

    private String findWisprPackage() {
        InputMethodManager imm = inputMethods();
        if (imm != null) {
            try {
                List<InputMethodInfo> enabled = imm.getEnabledInputMethodList();
                if (enabled != null) {
                    for (InputMethodInfo info : enabled) {
                        if (isWisprMethod(info)) return info.getPackageName();
                    }
                }
                List<InputMethodInfo> all = imm.getInputMethodList();
                if (all != null) {
                    for (InputMethodInfo info : all) {
                        if (isWisprMethod(info)) return info.getPackageName();
                    }
                }
            } catch (Exception ignored) { /* fall through */ }
        }
        String active = activeKeyboardId();
        String activePackage = active.contains("/") ? active.substring(0, active.indexOf('/')) : active;
        return isWisprIdentifier(activePackage) ? activePackage : "";
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("platform", "android");
        result.put("native", true);
        boolean installed = false;
        boolean enabled = false;
        boolean keyboardInstalled = false;
        String wisprPackage = "";
        int enabledCount = 0;
        try {
            InputMethodManager imm = inputMethods();
            if (imm != null) {
                List<InputMethodInfo> all = imm.getInputMethodList();
                if (all != null) {
                    for (InputMethodInfo info : all) {
                        if (isWisprMethod(info)) {
                            installed = true;
                            if (wisprPackage.isEmpty()) wisprPackage = info.getPackageName();
                        }
                    }
                }
                List<InputMethodInfo> enabledList = imm.getEnabledInputMethodList();
                if (enabledList != null) {
                    enabledCount = enabledList.size();
                    for (InputMethodInfo info : enabledList) {
                        if (isWisprMethod(info)) {
                            enabled = true;
                            if (wisprPackage.isEmpty()) wisprPackage = info.getPackageName();
                        }
                    }
                }
            }
            keyboardInstalled = enabledCount > 0;
        } catch (Exception ignored) { /* report defaults */ }
        String active = activeKeyboardId();
        boolean activeWispr = isWisprIdentifier(active);
        if (activeWispr && wisprPackage.isEmpty()) {
            wisprPackage = active.contains("/") ? active.substring(0, active.indexOf('/')) : active;
        }
        if (activeWispr) installed = true;
        result.put("wisprInstalled", installed);
        result.put("wisprEnabled", enabled || activeWispr);
        result.put("wisprActive", activeWispr);
        result.put("keyboardInstalled", keyboardInstalled);
        result.put("wisprPackage", wisprPackage);
        result.put("activeKeyboard", active);
        result.put("enabledKeyboards", enabledCount);
        call.resolve(result);
    }

    /** Opens Android's keyboard settings so the owner can enable or choose Wispr Flow. */
    @PluginMethod
    public void openKeyboardSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not open Android keyboard settings.", error);
        }
    }

    /** Shows Android's own keyboard picker. The owner chooses the keyboard. */
    @PluginMethod
    public void openKeyboardPicker(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                InputMethodManager imm = inputMethods();
                if (imm == null) {
                    call.reject("Android keyboard service is not available.");
                    return;
                }
                imm.showInputMethodPicker();
                call.resolve();
            } catch (Exception error) {
                call.reject("Could not show the keyboard picker.", error);
            }
        });
    }

    /** Opens Wispr Flow's own app when it is installed. No external store link is used. */
    @PluginMethod
    public void openWisprFlow(PluginCall call) {
        JSObject result = new JSObject();
        try {
            PackageManager manager = getContext().getPackageManager();
            List<String> candidates = new ArrayList<>();
            String detected = findWisprPackage();
            if (!detected.isEmpty()) candidates.add(detected);
            for (String candidate : WISPR_PACKAGES) {
                if (!candidates.contains(candidate)) candidates.add(candidate);
            }
            for (String packageName : candidates) {
                Intent launch = manager.getLaunchIntentForPackage(packageName);
                if (launch != null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(launch);
                    result.put("opened", true);
                    result.put("packageName", packageName);
                    call.resolve(result);
                    return;
                }
            }
            result.put("opened", false);
            result.put("packageName", "");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not open Wispr Flow.", error);
        }
    }

    /** Returns text shared by the owner through Android's share sheet, once. */
    @PluginMethod
    public void consumeSharedText(PluginCall call) {
        JSObject result = new JSObject();
        synchronized (SHARED_LOCK) {
            result.put("text", pendingSharedText);
            pendingSharedText = "";
        }
        call.resolve(result);
    }
}
