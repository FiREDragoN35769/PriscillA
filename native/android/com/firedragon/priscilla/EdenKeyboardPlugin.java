package com.firedragon.priscilla;

import android.content.Context;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Hide Android's soft keyboard immediately when a chat message is sent. */
@CapacitorPlugin(name = "EdenKeyboard")
public class EdenKeyboardPlugin extends Plugin {
    @PluginMethod
    public void hide(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                View focused = getActivity().getCurrentFocus();
                View target = focused != null ? focused : getBridge().getWebView();
                if (focused != null) focused.clearFocus();
                InputMethodManager manager = (InputMethodManager)
                    getContext().getSystemService(Context.INPUT_METHOD_SERVICE);
                if (manager != null) manager.hideSoftInputFromWindow(target.getWindowToken(), 0);
                call.resolve();
            } catch (Exception error) {
                call.reject("Could not hide Android keyboard.", error);
            }
        });
    }
}
