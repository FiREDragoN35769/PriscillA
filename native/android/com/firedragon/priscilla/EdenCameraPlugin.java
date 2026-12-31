package com.firedragon.priscilla;

import android.Manifest;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Explicit user-approved Android camera access for private PriscillA video chat. */
@CapacitorPlugin(name = "EdenCamera", permissions = {
    @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
})
public class EdenCameraPlugin extends Plugin {
    @PluginMethod
    public void requestCamera(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            result(call, true);
        } else requestPermissionForAlias("camera", call, "cameraPermission");
    }

    @PermissionCallback
    private void cameraPermission(PluginCall call) {
        result(call, getPermissionState("camera") == PermissionState.GRANTED);
    }

    private void result(PluginCall call, boolean granted) {
        JSObject response = new JSObject();
        response.put("granted", granted);
        call.resolve(response);
    }
}
