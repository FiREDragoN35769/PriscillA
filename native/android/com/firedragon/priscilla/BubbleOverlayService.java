package com.firedragon.priscilla;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.EditText;
import android.view.inputmethod.EditorInfo;
import android.text.InputType;
import org.json.JSONArray;
import org.json.JSONObject;
import com.sin.ai.LocalInferenceBridge;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Locale;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.file.Files;

/**
 * PriscillA's permission-based, user-controlled floating overlay.
 * It does not capture other apps' screens or impersonate a live assistant.
 * Tapping the portrait opens controls in place rather than switching apps.
 */
public class BubbleOverlayService extends Service {
    public static volatile boolean running = false;
    public static final String ACTION_AVATAR = "com.firedragon.priscilla.SET_BUBBLE_AVATAR";
    private static final String CHANNEL = "eden_everywhere";
    private static final String PREFS = "eden_everywhere_bubble";
    private static final String AVATAR_FILE = "eden-bubble-avatar.png";
    private static final int COLLAPSED_DP = 62;
    private static final int PANEL_WIDTH_DP = 320;
    private static final int PANEL_HEIGHT_DP = 416;

    private WindowManager windowManager;
    private FrameLayout bubble;
    private FrameLayout portrait;
    private LinearLayout panel;
    private ImageView avatar;
    private TextView fallback;
    private WindowManager.LayoutParams position;
    private boolean expanded = false;
    private Bitmap avatarBitmap;
    // The Android activity owns the already-loaded local GGUF; do not load a
    // competing model copy just to answer from the floating chat overlay.
    public static volatile LocalInferenceBridge sharedEngine;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ArrayDeque<JSONObject> chatHistory = new ArrayDeque<>();
    private ScrollView transcriptScroll;
    private TextView transcript;
    private EditText messageInput;
    private Button sendButton;
    private Button speakerButton;
    private OfflineSpeech voice;
    private SpeechRecognizer recognizer;
    private boolean voiceEnabled = true;
    private volatile boolean replying;
    private int px(float dp) { return Math.round(dp * getResources().getDisplayMetrics().density); }
    private int size() { return expanded ? px(PANEL_WIDTH_DP) : px(COLLAPSED_DP); }
    private int height() { return expanded ? px(PANEL_HEIGHT_DP) : px(COLLAPSED_DP); }

    @Override public void onCreate() {
        super.onCreate();
        running = true;
        voice = new OfflineSpeech(this, (id, value, error) -> {
            if (error) ui.post(() -> addChatLine("Voice", value));
        });
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "PriscillA Everywhere",
                    NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Draggable floating PriscillA controls");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent open = launch == null ? null : PendingIntent.getActivity(this, 1, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        builder.setSmallIcon(android.R.drawable.ic_menu_view)
                .setContentTitle("PriscillA Everywhere")
                .setContentText("Tap the bubble for controls, drag to move or stop from its panel")
                .setOngoing(true);
        if (open != null) builder.setContentIntent(open);
        startForeground(7731, builder.build());
        createOverlay();
    }

    private GradientDrawable surface(int fill, int radiusDp) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(px(radiusDp));
        drawable.setStroke(px(2), 0xffcfb76c);
        return drawable;
    }

    private Button control(String title, Runnable action) {
        Button button = new Button(this);
        button.setText(title);
        button.setAllCaps(false);
        button.setTextSize(12f);
        button.setTextColor(0xfff2d88b);
        button.setBackground(surface(0xff14382f, 10));
        button.setOnClickListener(v -> action.run());
        return button;
    }

    private void createOverlay() {
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        if (windowManager == null || (Build.VERSION.SDK_INT >= 23 &&
                !android.provider.Settings.canDrawOverlays(this))) {
            stopSelf();
            return;
        }
        position = new WindowManager.LayoutParams(px(COLLAPSED_DP), px(COLLAPSED_DP),
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                        : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        position.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
        position.gravity = Gravity.TOP | Gravity.START;
        position.x = getSharedPreferences(PREFS, MODE_PRIVATE).getInt("x",
                getResources().getDisplayMetrics().widthPixels - px(COLLAPSED_DP));
        position.y = getSharedPreferences(PREFS, MODE_PRIVATE).getInt("y", px(132));
        clampPosition();

        bubble = new FrameLayout(this);
        bubble.setContentDescription("PriscillA Everywhere floating controls");

        portrait = new FrameLayout(this);
        GradientDrawable edge = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR, new int[]{0xffc5ac5f, 0xff0b2620, 0xff5aaf93});
        edge.setShape(GradientDrawable.OVAL);
        edge.setStroke(px(2), 0xfff3d883);
        portrait.setBackground(edge);
        portrait.setClipToOutline(true);
        portrait.setContentDescription("PriscillA: tap for assistant controls or drag to move");
        bubble.addView(portrait, new FrameLayout.LayoutParams(px(COLLAPSED_DP), px(COLLAPSED_DP), Gravity.TOP | Gravity.START));
        avatar = new ImageView(this);
        avatar.setScaleType(ImageView.ScaleType.CENTER_CROP);
        avatar.setVisibility(View.GONE);
        portrait.addView(avatar, new FrameLayout.LayoutParams(px(54), px(54), Gravity.CENTER));
        fallback = new TextView(this);
        fallback.setBackgroundResource(R.drawable.priscilla_portrait);
        fallback.setTextColor(0xfff3d883);
        fallback.setGravity(Gravity.CENTER);
        fallback.setTextSize(14);
        portrait.addView(fallback, new FrameLayout.LayoutParams(-1, -1));

        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(px(10), px(10), px(10), px(8));
        panel.setBackground(surface(0xee09221c, 16));
        panel.setVisibility(View.GONE);
        FrameLayout.LayoutParams panelParams = new FrameLayout.LayoutParams(
                px(PANEL_WIDTH_DP), px(PANEL_HEIGHT_DP - COLLAPSED_DP - 4),
                Gravity.TOP | Gravity.START);
        panelParams.topMargin = px(COLLAPSED_DP + 4);
        bubble.addView(panel, panelParams);

        // This is a real local chat, not an inert settings menu.
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView heading = new TextView(this);
        heading.setText("PriscillA chat");
        heading.setTextSize(17);
        heading.setTextColor(0xffffd884);
        header.addView(heading, new LinearLayout.LayoutParams(0, px(44), 1));
        Button closePanel = control("×", () -> setExpanded(false));
        closePanel.setContentDescription("Close chat and leave only PriscillA bubble");
        header.addView(closePanel, new LinearLayout.LayoutParams(px(48), px(44)));
        panel.addView(header);

        transcriptScroll = new ScrollView(this);
        transcriptScroll.setFillViewport(true);
        transcript = new TextView(this);
        transcript.setText("PriscillA: Type a message, or tap Talk for offline voice.\n");
        transcript.setTextSize(13);
        transcript.setTextColor(0xfff6eac4);
        transcript.setPadding(px(6), px(6), px(6), px(8));
        transcriptScroll.addView(transcript);
        panel.addView(transcriptScroll, new LinearLayout.LayoutParams(-1, 0, 1f));

        messageInput = new EditText(this);
        messageInput.setSingleLine(true);
        messageInput.setHint("Talk to PriscillA...");
        messageInput.setHintTextColor(0xffa9a8a0);
        messageInput.setTextColor(0xffffffff);
        messageInput.setTextSize(14);
        messageInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        messageInput.setImeOptions(EditorInfo.IME_ACTION_SEND);
        messageInput.setBackground(surface(0xff091a16, 7));
        messageInput.setPadding(px(7), 0, px(7), 0);
        messageInput.setOnEditorActionListener((view, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEND) { sendChat(); return true; }
            return false;
        });
        panel.addView(messageInput, new LinearLayout.LayoutParams(-1, px(44)));

        LinearLayout talkActions = new LinearLayout(this);
        talkActions.setOrientation(LinearLayout.HORIZONTAL);
        Button mic = control("Talk", this::listen);
        mic.setContentDescription("Speak to PriscillA using on-device microphone");
        sendButton = control("Send", this::sendChat);
        sendButton.setContentDescription("Send typed message to PriscillA's local AI");
        speakerButton = control("Speaker on", () -> {
            voiceEnabled = !voiceEnabled;
            if (!voiceEnabled && voice != null) voice.stop();
            speakerButton.setText(voiceEnabled ? "Speaker on" : "Speaker off");
        });
        speakerButton.setContentDescription("Toggle PriscillA speaking replies aloud");
        talkActions.addView(mic, new LinearLayout.LayoutParams(0, px(44), .85f));
        talkActions.addView(sendButton, new LinearLayout.LayoutParams(0, px(44), .85f));
        talkActions.addView(speakerButton, new LinearLayout.LayoutParams(0, px(44), 1.35f));
        panel.addView(talkActions);

        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.HORIZONTAL);
        Button minimize = control("Back to bubble", () -> setExpanded(false));
        minimize.setContentDescription("Minimize floating chat to PriscillA's portrait");
        Button open = control("Full PriscillA app", this::openEden);
        open.setContentDescription("Open the full PriscillA app for models and settings");
        Button stop = control("Stop bubble", this::stopSelf);
        stop.setContentDescription("Remove the floating PriscillA bubble");
        controls.addView(minimize, new LinearLayout.LayoutParams(0, px(44), 1.3f));
        controls.addView(open, new LinearLayout.LayoutParams(0, px(44), 1.2f));
        controls.addView(stop, new LinearLayout.LayoutParams(0, px(44), 1.15f));
        panel.addView(controls);
        portrait.setOnTouchListener(new View.OnTouchListener() {
            private float downX, downY;
            private int originX, originY;
            private boolean dragged;
            @Override public boolean onTouch(View v, MotionEvent event) {
                if (position == null || windowManager == null) return false;
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = event.getRawX();
                        downY = event.getRawY();
                        originX = position.x;
                        originY = position.y;
                        dragged = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - downX;
                        float dy = event.getRawY() - downY;
                        if (Math.hypot(dx, dy) > px(8)) dragged = true;
                        if (dragged) {
                            position.x = originX + Math.round(dx);
                            position.y = originY + Math.round(dy);
                            clampPosition();
                            updateOverlay();
                        }
                        return true;
                    case MotionEvent.ACTION_CANCEL:
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!dragged) setExpanded(!expanded);
                        else {
                            if (!expanded) {
                                int screenWidth = getResources().getDisplayMetrics().widthPixels;
                                position.x = position.x < screenWidth / 2 ? 0 :
                                        Math.max(0, screenWidth - px(COLLAPSED_DP));
                            }
                            clampPosition();
                            updateOverlay();
                            savePosition();
                        }
                        return true;
                    default: return false;
                }
            }
        });
        try {
            windowManager.addView(bubble, position);
            loadAvatar();
        } catch (Exception error) {
            stopSelf();
        }
    }

    private void clampPosition() {
        if (position == null) return;
        int width = getResources().getDisplayMetrics().widthPixels;
        int height = getResources().getDisplayMetrics().heightPixels;
        position.x = Math.max(0, Math.min(width - size(), position.x));
        position.y = Math.max(0, Math.min(height - height(), position.y));
    }

    private void updateOverlay() {
        if (bubble == null || windowManager == null || position == null) return;
        try { windowManager.updateViewLayout(bubble, position); }
        catch (Exception ignored) { /* Window may have been closed. */ }
    }

    private void setExpanded(boolean value) {
        if (expanded == value) return;
        int screenWidth = getResources().getDisplayMetrics().widthPixels;
        boolean dockLeft = position.x + position.width / 2 < screenWidth / 2;
        expanded = value;
        position.flags = expanded ? WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                : WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        position.width = size();
        position.height = height();
        // Expand inward from the same edge and collapse back to that edge.
        // A panel opened from the right must never disappear off the screen.
        position.x = dockLeft ? 0 : Math.max(0, screenWidth - size());
        panel.setVisibility(expanded ? View.VISIBLE : View.GONE);
        clampPosition();
        updateOverlay();
        savePosition();
    }

    private void savePosition() {
        if (position != null) getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putInt("x", position.x).putInt("y", position.y).apply();
    }

    private void addChatLine(String who, String line) {
        if (transcript == null || line == null || line.trim().isEmpty()) return;
        String previous = transcript.getText().toString();
        // Bound overlay text memory, retaining the latest exchange.
        if (previous.length() > 8000) previous = previous.substring(previous.length() - 5000);
        transcript.setText(previous + "\n" + who + ": " + line.trim() + "\n");
        if (transcriptScroll != null) transcriptScroll.post(() -> transcriptScroll.fullScroll(View.FOCUS_DOWN));
    }

    private void sendChat() {
        if (messageInput == null || replying) return;
        final String question = messageInput.getText().toString().trim();
        if (question.isEmpty()) return;
        messageInput.setText("");
        addChatLine("You", question);
        replying = true;
        if (sendButton != null) sendButton.setEnabled(false);
        try {
            JSONObject item = new JSONObject();
            item.put("role", "user"); item.put("content", question);
            chatHistory.addLast(item);
            while (chatHistory.size() > 10) chatHistory.removeFirst();
        } catch (Exception error) { addChatLine("PriscillA", "Could not prepare the conversation."); }
        final JSONArray messages = new JSONArray();
        try {
            JSONObject system = new JSONObject();
            system.put("role", "system");
            system.put("content", "You are PriscillA, a friendly offline creative companion. Speak briefly and naturally. Do not claim to see another app's screen or perform an action unless it actually happened. Never reveal internal motion codes.");
            messages.put(system);
            for (JSONObject line : chatHistory) messages.put(line);
        } catch (Exception ignored) { }
        new Thread(() -> {
            String reply;
            try {
                LocalInferenceBridge engine = sharedEngine;
                if (engine == null) reply = "Open the full PriscillA app first to initialize my offline AI, then come back to the bubble.";
                else if (!engine.isAvailable()) {
                    engine.prepare();
                    reply = "My offline AI isn't ready yet: " + engine.status();
                } else {
                    reply = engine.generateChat(messages.toString())
                        .replaceAll("(?i)\\[MOTION[^]]*]", "").trim();
                    if (reply.isEmpty()) reply = "I'm here.";
                }
            } catch (Exception error) {
                reply = "Offline chat error: " + (error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage());
            }
            final String answer = reply;
            ui.post(() -> {
                if (transcript == null) return;
                addChatLine("PriscillA", answer);
                try {
                    JSONObject item = new JSONObject();
                    item.put("role", "assistant"); item.put("content", answer);
                    chatHistory.addLast(item);
                    while (chatHistory.size() > 10) chatHistory.removeFirst();
                } catch (Exception ignored) { }
                replying = false;
                if (sendButton != null) sendButton.setEnabled(true);
                if (voiceEnabled && voice != null && voice.isReady() && sharedEngine != null && sharedEngine.isAvailable())
                    voice.speak(answer, 1f, .85f, "eden-bubble-reply");
            });
        }, "PriscillA-Overlay-Chat").start();
    }

    private void closeRecognizer() {
        if (recognizer != null) {
            recognizer.cancel();
            recognizer.destroy();
            recognizer = null;
        }
    }

    private void listen() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            addChatLine("Microphone", "An offline speech recognizer isn't installed on this phone.");
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            addChatLine("Microphone", "Open PriscillA and grant microphone permission before using Talk here.");
            return;
        }
        try {
            closeRecognizer();
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) { addChatLine("Microphone", "Listening..."); }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onError(int error) {
                    if (error != SpeechRecognizer.ERROR_NO_MATCH && error != SpeechRecognizer.ERROR_SPEECH_TIMEOUT)
                        addChatLine("Microphone", "On-device recognition error " + error + ". Check microphone availability.");
                    closeRecognizer();
                }
                @Override public void onResults(Bundle results) {
                    ArrayList<String> words = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    closeRecognizer();
                    if (words != null && !words.isEmpty() && messageInput != null) {
                        messageInput.setText(words.get(0));
                        sendChat();
                    }
                }
                @Override public void onPartialResults(Bundle results) {}
                @Override public void onEvent(int eventType, Bundle params) {}
            });
            Intent request = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            request.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            request.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            request.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
            recognizer.startListening(request);
        } catch (Exception error) {
            closeRecognizer();
            addChatLine("Microphone", "Could not start offline listening: " + error.getMessage());
        }
    }

    private void openEden() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            setExpanded(false);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            try { startActivity(launch); }
            catch (Exception ignored) { /* Leave bubble usable. */ }
        }
    }

    private void loadAvatar() {
        File file = new File(getFilesDir(), AVATAR_FILE);
        if (!file.isFile()) return;
        try {
            byte[] bytes = Files.readAllBytes(file.toPath());
            if (bytes.length < 250000) showAvatar(bytes);
        } catch (Exception ignored) { /* Keep label fallback. */ }
    }

    private void showAvatar(byte[] bytes) {
        if (avatar == null) return;
        Bitmap image = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        if (image == null) return;
        Bitmap previous = avatarBitmap;
        avatarBitmap = image;
        avatar.setImageBitmap(image);
        avatar.setVisibility(View.VISIBLE);
        if (fallback != null) fallback.setVisibility(View.GONE);
        if (previous != null && previous != image) previous.recycle();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_AVATAR.equals(intent.getAction())) {
            try {
                String encoded = intent.getStringExtra("image");
                if (encoded != null && encoded.length() < 300000) {
                    byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                    if (bytes.length < 250000) {
                        showAvatar(bytes);
                        try (FileOutputStream output = openFileOutput(AVATAR_FILE, MODE_PRIVATE)) {
                            output.write(bytes);
                        }
                    }
                }
            } catch (Exception ignored) { /* Keep the previous avatar. */ }
        }
        return START_NOT_STICKY;
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        clampPosition();
        updateOverlay();
        savePosition();
    }

    @Override public void onDestroy() {
        running = false;
        if (bubble != null && windowManager != null) {
            try { windowManager.removeView(bubble); } catch (Exception ignored) {}
        }
        bubble = null;
        avatar = null;
        transcript = null;
        messageInput = null;
        sendButton = null;
        closeRecognizer();
        if (voice != null) { voice.close(); voice = null; }
        if (avatarBitmap != null) avatarBitmap.recycle();
        avatarBitmap = null;
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
