package com.firedragon.priscilla;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "EdenEverywhere")
public class EdenEverywherePlugin extends Plugin {
    private boolean allowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
                Settings.canDrawOverlays(getContext());
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("active", BubbleOverlayService.running);
        result.put("permission", allowed());
        call.resolve(result);
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("PriscillA must be open to request overlay permission.");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getContext().getPackageName()));
            try {
                activity.startActivity(intent);
            } catch (Exception error) {
                call.reject("Could not open Android overlay settings: " + error.getMessage());
                return;
            }
        }
        JSObject result = new JSObject();
        result.put("opened", true);
        call.resolve(result);
    }

    @PluginMethod
    public void show(PluginCall call) {
        JSObject result = new JSObject();
        if (!allowed()) {
            result.put("started", false);
            result.put("permissionRequired", true);
            call.resolve(result);
            return;
        }
        try {
            // Share the already loaded local model with the overlay. It must not
            // pretend to respond without the actual offline inference engine.
            if (getActivity() instanceof MainActivity)
                BubbleOverlayService.sharedEngine = ((MainActivity)getActivity()).getEdenInference();
            Intent intent = new Intent(getContext(), BubbleOverlayService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(intent);
            } else getContext().startService(intent);
            result.put("started", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not start the floating bubble: " + error.getMessage());
        }
    }

    @PluginMethod
    public void hide(PluginCall call) {
        getContext().stopService(new Intent(getContext(), BubbleOverlayService.class));
        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);
    }

    @PluginMethod
    public void updateAvatar(PluginCall call) {
        if (!BubbleOverlayService.running) {
            JSObject result = new JSObject();
            result.put("updated", false);
            call.resolve(result);
            return;
        }
        String base64 = call.getString("base64");
        if (base64 == null || base64.length() > 300000) {
            call.reject("Bubble avatar image must be a small, encoded image.");
            return;
        }
        Intent intent = new Intent(getContext(), BubbleOverlayService.class);
        intent.setAction(BubbleOverlayService.ACTION_AVATAR);
        intent.putExtra("image", base64);
        getContext().startService(intent);
        JSObject result = new JSObject();
        result.put("updated", true);
        call.resolve(result);
    }
}
