package com.sin.ai;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Environment;
import android.os.IBinder;
import java.io.File;
import java.io.FileInputStream;

/** Resolves existing dedicated, shared, and legacy chat models without downloading or deleting files. */
public final class ModelDownloadService extends Service {
    static final String MODEL_NAME = "Qwen3.5-2B-Uncensored-HauhauCS-Aggressive-Q6_K.gguf";
    static final String SHARED_MODEL_DIRECTORY = "SIN/qwen3.5_models";
    static final String SHARED_GARDEN_MODEL = "qwen3-4b-abl-q4_0.gguf";
    static final long MIN_MODEL_BYTES = 256_000_000L;
    static final long MAX_PHONE_MODEL_BYTES = 6_000_000_000L;
    private static final String PREFS = "sin_model_download_v5";
    private static final String KEY_STATE = "state", KEY_STATUS = "status", KEY_PROGRESS = "progress", KEY_PATH = "path";

    public static void start(Context context) {
        File ready = findExistingModel(context);
        if (ready != null) { markComplete(context, ready); return; }
        prefs(context).edit().putString(KEY_STATE, "missing").putString(KEY_STATUS, "PriscillA chat model not found in shared Downloads").putInt(KEY_PROGRESS, 0).apply();
    }

    static String state(Context c) { return prefs(c).getString(KEY_STATE, "idle"); }
    static String status(Context c) { return prefs(c).getString(KEY_STATUS, "PriscillA chat model discovery not started"); }
    static int progress(Context c) { return prefs(c).getInt(KEY_PROGRESS, 0); }
    static String modelPath(Context c) { return prefs(c).getString(KEY_PATH, ""); }
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean canScanPublicDownloads() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.R || Environment.isExternalStorageManager();
    }

    static File sharedModelDirectory() {
        return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), SHARED_MODEL_DIRECTORY);
    }

    // Accept harmless spelling/case/spacing differences without scanning unrelated models.
    private static String normalizedName(String name) {
        return name.toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private static File resolvePath(File root, String path) {
        File current = root;
        for (String part : path.split("/")) {
            File exact = new File(current, part);
            if (exact.exists()) { current = exact; continue; }
            File[] matches = current.listFiles();
            File match = null;
            if (matches != null) for (File child : matches) {
                if (!normalizedName(child.getName()).equals(normalizedName(part))) continue;
                if (match != null) { match = null; break; }
                match = child;
            }
            current = match == null ? exact : match;
        }
        return current;
    }

    private static File findNamedModel(File dir, String target, int depth) {
        if (dir == null || depth < 0 || !dir.exists()) return null;
        File[] files;
        try { files = dir.listFiles(); } catch (Throwable e) { return null; }
        if (files == null) return null;
        String wanted = normalizedName(target);
        for (File f : files) {
            if (f != null && f.isFile() && normalizedName(f.getName()).equals(wanted) && validModelFile(f)) return f;
        }
        if (depth == 0) return null;
        for (File f : files) if (f != null && f.isDirectory()) {
            File found = findNamedModel(f, target, depth - 1);
            if (found != null) return found;
        }
        return null;
    }

    // Shared models live under Download/GardeN of EdeN/GardeN of EdeN ModeLs.
    // Keep the older Download/EdeN path as a fallback.
    private static File findSharedGardenModel(File downloads) {
        for (String path : new String[] {
            "GardeN of EdeN/GardeN of EdeN ModeLs/" + SHARED_GARDEN_MODEL,
            "EdeN/GardeN of EdeN ModeLs/" + SHARED_GARDEN_MODEL,
            "GardeN of EdeN/" + SHARED_GARDEN_MODEL,
            "EdeN/" + SHARED_GARDEN_MODEL
        }) {
            File candidate = resolvePath(downloads, path);
            if (validModelFile(candidate)) return candidate;
        }
        for (String root : new String[] {"GardeN of EdeN", "EdeN"}) {
            File found = findNamedModel(resolvePath(downloads, root), SHARED_GARDEN_MODEL, 4);
            if (found != null) return found;
        }
        return null;
    }

    static File findExistingModel(Context context) {
        if (canScanPublicDownloads()) {
            File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            File dedicated = resolvePath(downloads, "PriscillA/PriscillAs Models/priscilla-q4_k_m.gguf");
            if (validModelFile(dedicated)) return dedicated;
            for (String root : new String[] {"PriscillA"}) {
                for (String folder : new String[] {"PriscillAs Models", "PriscillA Models", "Models"}) {
                    File candidate = resolvePath(downloads, root + "/" + folder + "/priscilla-q4_k_m.gguf");
                    if (validModelFile(candidate)) return candidate;
                }
            }
            File folder = dedicated.getParentFile();
            File[] candidates = folder == null ? null : folder.listFiles();
            if (candidates != null) {
                java.util.Arrays.sort(candidates, java.util.Comparator.comparingLong(File::length).thenComparing(File::getName));
                for (File candidate : candidates) {
                    if (validModelFile(candidate)) return candidate;
                }
            }
            File appModels = anyGgufInFolder(resolvePath(downloads, "PriscillA/priscillamodels"));
            if (appModels != null) return appModels;
            File shared = findSharedGardenModel(downloads);
            if (shared != null) return shared;
            File legacyDirectory = sharedModelDirectory();
            File legacyExact = new File(legacyDirectory, MODEL_NAME);
            if (validModelFile(legacyExact)) return legacyExact;
            File legacy = findValidGguf(legacyDirectory, 2);
            if (legacy != null) return legacy;
        }
        String remembered = modelPath(context);
        if (remembered != null && !remembered.trim().isEmpty()) {
            File f = new File(remembered);
            if (preferredModelFile(f)) return f;
        }
        File internal = new File(context.getFilesDir(), MODEL_NAME);
        if (preferredModelFile(internal)) return internal;
        File[] dirs = context.getExternalFilesDirs(null);
        if (dirs != null) for (File dir : dirs) {
            if (dir == null) continue;
            File exact = new File(dir, MODEL_NAME);
            if (preferredModelFile(exact)) return exact;
            File found = findValidGguf(dir, 2);
            if (found != null) return found;
        }
        return null;
    }

    private static File findValidGguf(File dir, int depth) {
        if (dir == null || depth < 0 || !dir.exists()) return null;
        File[] files;
        try { files = dir.listFiles(); } catch (Throwable e) { return null; }
        if (files == null) return null;
        for (File f : files) if (f != null && f.isFile() && preferredModelFile(f)) return f;
        if (depth == 0) return null;
        for (File f : files) if (f != null && f.isDirectory()) {
            File found = findValidGguf(f, depth - 1);
            if (found != null) return found;
        }
        return null;
    }

    private static void markComplete(Context c, File f) {
        prefs(c).edit().putString(KEY_PATH, f.getAbsolutePath()).putString(KEY_STATE, "complete").putString(KEY_STATUS, "PriscillA chat local model ready").putInt(KEY_PROGRESS, 100).apply();
    }

    static boolean validModelFile(File f) {
        if (f == null || !f.isFile() || f.length() < MIN_MODEL_BYTES || f.length() > MAX_PHONE_MODEL_BYTES) return false;
        String filename = f.getName().toLowerCase(java.util.Locale.ROOT);
        if (!filename.endsWith(".gguf") || filename.contains("mmproj")
            || filename.contains("flux") || filename.contains("klein")
            || filename.contains("z-image") || filename.contains("zimage")
            || filename.contains("vae") || filename.contains("encoder")) return false;
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] m = new byte[4];
            return in.read(m) == 4 && m[0] == 'G' && m[1] == 'G' && m[2] == 'U' && m[3] == 'F';
        } catch (Throwable e) { return false; }
    }

    private static boolean preferredModelFile(File f) {
        if (!validModelFile(f)) return false;
        String name = f.getName().toLowerCase();
        if (!name.endsWith(".gguf") || name.contains("mmproj")) return false;
        return MODEL_NAME.equalsIgnoreCase(f.getName())
            || name.contains("qwen3-4b-abl")
            || name.contains("qwen3.5")
            || name.contains("qwen3")
            || name.contains("uncensored");
    }

    private static File anyGgufInFolder(File folder) {
        if (folder == null || !folder.isDirectory()) return null;
        File[] files;
        try { files = folder.listFiles(); } catch (Throwable e) { return null; }
        if (files == null) return null;
        java.util.Arrays.sort(files, java.util.Comparator.comparingLong(File::length).thenComparing(File::getName));
        for (File f : files) if (f != null && f.isFile() && validModelFile(f)) return f;
        return null;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        start(this);
        stopSelf(startId);
        return START_NOT_STICKY;
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
