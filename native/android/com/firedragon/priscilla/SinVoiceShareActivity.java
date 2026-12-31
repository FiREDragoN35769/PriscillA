package com.firedragon.priscilla;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/**
 * User-triggered Android share target for text/plain (for example, text the
 * owner shares from Wispr Flow). It stores the text in memory, brings the app
 * forward and closes. It never starts automatically and never reads other apps.
 */
public class SinVoiceShareActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent received = getIntent();
        if (received != null
            && Intent.ACTION_SEND.equals(received.getAction())
            && received.getType() != null
            && received.getType().startsWith("text/plain")) {
            CharSequence text = received.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (text != null) SinVoiceInputPlugin.offerSharedText(text.toString());
        }
        try {
            Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                startActivity(launch);
            }
        } catch (Exception ignored) { /* the app is already in front */ }
        finish();
    }
}
