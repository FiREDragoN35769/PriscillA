package com.firedragon.priscilla;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.provider.MediaStore;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.atomic.AtomicBoolean;

/** User-selected folders only; no broad storage or media permission is required. */
@CapacitorPlugin(name = "EdenAssets")
public class EdenAssetsPlugin extends Plugin {
    private final AtomicBoolean pickerOpen = new AtomicBoolean(false);

    /** Android 11+ All files access is optional and must be enabled by the user. */
    private boolean hasAllFilesAccess() {
        return Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager();
    }

    @PluginMethod
    public void getStorageAccess(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("granted", hasAllFilesAccess());
        call.resolve(answer);
    }

    @PluginMethod
    public void requestStorageAccess(PluginCall call) {
        if (Build.VERSION.SDK_INT < 30) {
            call.reject("Use Choose folder or Browse GLB on this Android version.");
            return;
        }
        if (hasAllFilesAccess()) {
            JSObject answer = new JSObject(); answer.put("granted", true); call.resolve(answer);
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName()));
            startActivityForResult(call, intent, "storageAccessReturned");
        } catch (Exception error) {
            try {
                startActivityForResult(call,
                    new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION), "storageAccessReturned");
            } catch (Exception fallback) {
                call.reject("Could not open Android All files access settings.", fallback);
            }
        }
    }

    @ActivityCallback
    private void storageAccessReturned(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject answer = new JSObject();
        answer.put("granted", hasAllFilesAccess());
        call.resolve(answer);
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("eden-asset-folders", Context.MODE_PRIVATE);
    }

    private String kind(PluginCall call) {
        String value = call.getString("kind");
        if (!"body".equals(value) && !"background".equals(value)) {
            call.reject("Choose a character or environment folder.");
            return null;
        }
        return value;
    }

    private Uri folder(String kind) {
        String stored = preferences().getString(kind, null);
        if (stored == null) return null;
        Uri uri = Uri.parse(stored);
        for (UriPermission grant : getContext().getContentResolver().getPersistedUriPermissions()) {
            if (grant.isReadPermission() && grant.getUri().equals(uri)) return uri;
        }
        return null;
    }

    private String displayName(Uri uri, String fallback) {
        try (Cursor cursor = getContext().getContentResolver().query(uri,
                new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) return cursor.getString(0);
        } catch (Exception ignored) { /* A provider can omit display names. */ }
        return fallback;
    }

    private Uri document(Uri tree) {
        return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
    }

    @PluginMethod
    public void getFolders(PluginCall call) {
        execute(() -> {
            try {
                JSObject result = new JSObject();
                for (String kind : new String[] { "body", "background" }) {
                    JSObject value = new JSObject();
                    value.put("linked", folder(kind) != null);
                    value.put("name", preferences().getString(kind + "-name", ""));
                    result.put(kind, value);
                }
                call.resolve(result);
            } catch (Exception error) { call.reject("Could not check folder access.", error); }
        });
    }

    @PluginMethod
    public void chooseFolder(PluginCall call) {
        String kind = kind(call);
        if (kind == null) return;
        if (!pickerOpen.compareAndSet(false, true)) { call.reject("Finish the open file picker first."); return; }
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
            Uri previous = folder(kind);
            if (previous != null) intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, document(previous));
            startActivityForResult(call, intent, "folderChosen");
        } catch (Exception error) {
            pickerOpen.set(false);
            call.reject("Could not open folder access. Choose a subfolder inside Download.", error);
        }
    }

    @ActivityCallback
    private void folderChosen(PluginCall call, ActivityResult result) {
        pickerOpen.set(false);
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject cancelled = new JSObject(); cancelled.put("cancelled", true); call.resolve(cancelled); return;
        }
        String kind = kind(call);
        if (kind == null) return;
        execute(() -> {
            Uri uri = data.getData();
            try {
                if ((data.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) throw new IOException("Read access was not granted.");
                getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                String name = displayName(document(uri), "Selected folder");
                String previous = preferences().getString(kind, null);
                if (!preferences().edit().putString(kind, uri.toString()).putString(kind + "-name", name).commit()) {
                    throw new IOException("Could not remember the folder.");
                }
                // Release only this feature's old grant, and keep shared body/background grants.
                String otherKind = "body".equals(kind) ? "background" : "body";
                if (previous != null && !previous.equals(uri.toString()) && !previous.equals(preferences().getString(otherKind, null))) {
                    try { getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(previous), Intent.FLAG_GRANT_READ_URI_PERMISSION); }
                    catch (SecurityException ignored) { /* The old grant may already have been revoked. */ }
                }
                JSObject response = new JSObject(); response.put("name", name); response.put("linked", true); call.resolve(response);
            } catch (Exception error) {
                call.reject("Folder access was not saved; choose the folder and tap Use this folder, then Allow.", error);
            }
        });
    }

    @PluginMethod
    public void pickModel(PluginCall call) {
        String kind = kind(call);
        if (kind == null) return;
        if (!pickerOpen.compareAndSet(false, true)) { call.reject("Finish the open file picker first."); return; }
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*"); // GLBs are often labeled BIN by Android providers.
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
            Uri root = folder(kind);
            if (root != null) intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, document(root));
            startActivityForResult(call, intent, "modelChosen");
        } catch (Exception error) {
            pickerOpen.set(false);
            call.reject("Could not open the model picker.", error);
        }
    }

    /** Discover GLB files in a user-granted folder without requiring all-files access. */
    private List<JSObject> discoverModels(Uri tree) throws IOException {
        List<JSObject> items = new ArrayList<>();
        ArrayDeque<String> directories = new ArrayDeque<>();
        ArrayDeque<Integer> depths = new ArrayDeque<>();
        directories.add(DocumentsContract.getTreeDocumentId(tree));
        depths.add(0);
        int examined = 0;
        while (!directories.isEmpty() && examined < 500 && items.size() < 160) {
            String directoryId = directories.removeFirst();
            int depth = depths.removeFirst();
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, directoryId);
            try (Cursor cursor = getContext().getContentResolver().query(children,
                    new String[] { DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE,
                        DocumentsContract.Document.COLUMN_SIZE }, null, null, null)) {
                if (cursor == null) throw new IOException("Folder provider does not support listing; use Browse files.");
                while (cursor.moveToNext() && examined++ < 500 && items.size() < 160) {
                    String id = cursor.getString(0);
                    String name = cursor.isNull(1) ? "" : cursor.getString(1);
                    String mime = cursor.isNull(2) ? "" : cursor.getString(2);
                    if (id == null) continue;
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        if (depth < 2) { directories.addLast(id); depths.addLast(depth + 1); }
                    } else if (name.toLowerCase(Locale.ROOT).endsWith(".glb") ||
                               name.toLowerCase(Locale.ROOT).endsWith(".bin")) {
                        JSObject value = new JSObject();
                        value.put("id", id);
                        value.put("name", name);
                        value.put("size", cursor.isNull(3) ? 0 : cursor.getLong(3));
                        items.add(value);
                    }
                }
            } catch (SecurityException error) {
                throw new IOException("PriscillA no longer has access to this folder. Choose it again.", error);
            }
        }
        return items;
    }

    @PluginMethod
    public void listModels(PluginCall call) {
        String kind = kind(call);
        if (kind == null) return;
        execute(() -> {
            Uri tree = folder(kind);
            if (tree == null) {
                call.reject("Choose the " + ("body".equals(kind) ? "Characters" : "Environments") + " folder first.");
                return;
            }
            try {
                JSArray models = new JSArray();
                for (JSObject item : discoverModels(tree)) models.put(item);
                JSObject value = new JSObject();
                value.put("models", models);
                call.resolve(value);
            } catch (Exception error) { call.reject("Cannot list selected folder: " + error.getMessage(), error); }
        });
    }

    /**
     * Android's own Recent/media provider sometimes hands Samsung devices a
     * content://media URI whose grant cannot actually open the file. Try both
     * ContentResolver streams and file descriptors before a user-approved direct
     * shared-storage path. Do not request the same permission again in a loop.
     */
    private InputStream openModel(Uri uri) throws IOException {
        Exception failure = null;
        try {
            InputStream stream = getContext().getContentResolver().openInputStream(uri);
            if (stream != null) return stream;
        } catch (SecurityException | FileNotFoundException error) {
            failure = error;
        }
        // Some document providers advertise a file descriptor but reject
        // openInputStream. AssetFileDescriptor handles offsets safely.
        try {
            AssetFileDescriptor descriptor = getContext().getContentResolver().openAssetFileDescriptor(uri, "r");
            if (descriptor != null) return descriptor.createInputStream();
        } catch (SecurityException | FileNotFoundException error) {
            if (failure == null) failure = error;
        }

        if (hasAllFilesAccess() && "content".equalsIgnoreCase(uri.getScheme())) {
            // Prefer a provider-advertised physical path when available.
            try (Cursor cursor = getContext().getContentResolver().query(uri,
                    new String[] { MediaStore.MediaColumns.DATA }, null, null, null)) {
                if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) {
                    InputStream direct = openSharedCandidate(cursor.getString(0));
                    if (direct != null) return direct;
                }
            } catch (SecurityException | IllegalArgumentException ignored) {
                // Samsung's media provider may also refuse metadata queries.
            }
            // DocumentsProvider IDs such as primary:Download/model.glb and
            // raw:/storage/emulated/0/... can map to a real file without media.
            InputStream documentFile = openDocumentCandidate(uri);
            if (documentFile != null) return documentFile;
        }
        String cause = failure == null ? "" : " (" + failure.getClass().getSimpleName() + ")";
        throw new IOException("Android's picker refused this model" + cause +
            ". Use Browse phone / SD (direct) in PriscillA to import from shared storage without the broken media URI.", failure);
    }

    /** Only use canonical files inside the user's Android-approved shared volumes. */
    private InputStream openSharedCandidate(String path) {
        if (!hasAllFilesAccess() || path == null || path.isEmpty()) return null;
        try {
            File file = checkedSharedPath(path);
            if (file.isFile() && file.canRead()) return new FileInputStream(file);
        } catch (IOException | SecurityException ignored) { }
        return null;
    }

    private InputStream openDocumentCandidate(Uri uri) {
        if (!hasAllFilesAccess()) return null;
        String authority = uri.getAuthority();
        if (!"com.android.externalstorage.documents".equals(authority) &&
                !"com.android.providers.downloads.documents".equals(authority)) return null;
        try {
            String id = DocumentsContract.getDocumentId(uri);
            if (id.startsWith("raw:")) return openSharedCandidate(id.substring(4));
            int colon = id.indexOf(':');
            if (colon < 1) return null;
            String volumeName = id.substring(0, colon);
            String relative = id.substring(colon + 1);
            if ("primary".equalsIgnoreCase(volumeName)) {
                return openSharedCandidate(new File(Environment.getExternalStorageDirectory(), relative).getPath());
            }
            if ("home".equalsIgnoreCase(volumeName)) {
                return openSharedCandidate(new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), relative).getPath());
            }
            // For removable SD cards, use only volumes Android already reported.
            for (File volume : sharedVolumes()) {
                if (volume.getName().equalsIgnoreCase(volumeName)) {
                    InputStream stream = openSharedCandidate(new File(volume, relative).getPath());
                    if (stream != null) return stream;
                }
            }
        } catch (Exception ignored) { }
        return null;
    }

    /** Browses only shared-storage volumes after the owner explicitly grants
     * Android All files access. This avoids broken content://media picker grants. */
    private List<File> sharedVolumes() throws IOException {
        List<File> volumes = new ArrayList<>();
        File primary = Environment.getExternalStorageDirectory().getCanonicalFile();
        if (primary.isDirectory()) volumes.add(primary);
        File[] appVolumes = getContext().getExternalFilesDirs(null);
        if (appVolumes != null) for (File own : appVolumes) {
            if (own == null) continue;
            File volume = own.getCanonicalFile();
            for (int level = 0; level < 4 && volume.getParentFile() != null; level++)
                volume = volume.getParentFile();
            if (volume.isDirectory() && !volumes.contains(volume))
                volumes.add(volume);
        }
        return volumes;
    }

    private File checkedSharedPath(String path) throws IOException {
        if (!hasAllFilesAccess()) throw new IOException("Enable optional All files access in Android settings first.");
        if (path == null || path.isEmpty()) throw new IOException("Choose a storage volume.");
        File canonical = new File(path).getCanonicalFile();
        boolean granted = false;
        for (File root : sharedVolumes()) {
            String prefix = root.getPath() + File.separator;
            if (canonical.equals(root) || canonical.getPath().startsWith(prefix)) {
                granted = true;
                break;
            }
        }
        if (!granted) throw new IOException("Only shared internal storage and SD cards can be browsed.");
        return canonical;
    }

    private JSObject deviceEntry(File file, boolean directory) {
        JSObject entry = new JSObject();
        entry.put("path", file.getAbsolutePath());
        entry.put("name", file.getName());
        entry.put("isDirectory", directory);
        entry.put("size", directory ? 0 : file.length());
        return entry;
    }

    @PluginMethod
    public void browseDeviceFiles(PluginCall call) {
        execute(() -> {
            try {
                if (!hasAllFilesAccess()) throw new IOException("Enable optional All files access first.");
                String path = call.getString("path", "");
                JSArray entries = new JSArray();
                JSObject result = new JSObject();
                if (path.isEmpty()) {
                    List<File> roots = sharedVolumes();
                    for (File root : roots) entries.put(deviceEntry(root, true));
                    result.put("current", "");
                    result.put("parent", "");
                } else {
                    File directory = checkedSharedPath(path);
                    if (!directory.isDirectory() || !directory.canRead()) throw new IOException("This folder cannot be opened.");
                    File[] children = directory.listFiles();
                    if (children == null) throw new IOException("This storage directory cannot be listed.");
                    java.util.Arrays.sort(children, (a, b) -> {
                        if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                        return a.getName().compareToIgnoreCase(b.getName());
                    });
                    int displayed = 0;
                    for (File child : children) {
                        if (displayed >= 300) break;
                        // Never follow symlinks outside the volumes chosen by Android.
                        File safe;
                        try { safe = checkedSharedPath(child.getPath()); }
                        catch (IOException inaccessible) { continue; }
                        boolean directoryChild = safe.isDirectory();
                        if (directoryChild || (safe.isFile() &&
                            (safe.getName().toLowerCase(Locale.ROOT).endsWith(".glb") ||
                             safe.getName().toLowerCase(Locale.ROOT).endsWith(".bin")))) {
                            entries.put(deviceEntry(safe, directoryChild));
                            displayed++;
                        }
                    }
                    result.put("current", directory.getAbsolutePath());
                    File parent = directory.getParentFile();
                    boolean atRoot = sharedVolumes().stream().anyMatch(root -> root.equals(directory));
                    result.put("parent", atRoot || parent == null ? "" : parent.getAbsolutePath());
                }
                result.put("entries", entries);
                call.resolve(result);
            } catch (Exception error) { call.reject("Cannot browse device storage: " + error.getMessage(), error); }
        });
    }

    @PluginMethod
    public void useDeviceFile(PluginCall call) {
        String type = kind(call);
        if (type == null) return;
        execute(() -> {
            File temporary = null;
            try {
                File source = checkedSharedPath(call.getString("path", ""));
                String name = source.getName().toLowerCase(Locale.ROOT);
                if (!source.isFile() || !(name.endsWith(".glb") || name.endsWith(".bin")))
                    throw new IOException("Choose a GLB model, not a folder.");
                try (InputStream input = new FileInputStream(source)) {
                    temporary = GlbImport.toTemporaryFile(input, importsDirectory());
                }
                JSObject response = new JSObject();
                response.put("filePath", Uri.fromFile(temporary).toString());
                response.put("token", temporary.getName());
                response.put("name", source.getName());
                call.resolve(response);
            } catch (Exception error) {
                if (temporary != null) temporary.delete();
                call.reject("Could not read the selected device file: " + error.getMessage(), error);
            }
        });
    }

    private void importUri(PluginCall call, Uri uri) {
        File temporary = null;
        try {
            File directory = importsDirectory();
            File[] stale = directory.listFiles();
            if (stale != null) for (File file : stale) {
                if (file.getName().startsWith("eden-import-") && System.currentTimeMillis() - file.lastModified() > 86400000L) file.delete();
            }
            try (InputStream input = openModel(uri)) {
                if (input == null) throw new IOException("The selected file could not be opened.");
                temporary = GlbImport.toTemporaryFile(input, directory);
            }
            JSObject response = new JSObject();
            response.put("filePath", Uri.fromFile(temporary).toString());
            response.put("token", temporary.getName());
            response.put("name", displayName(uri, "model.glb"));
            call.resolve(response);
        } catch (Exception error) {
            if (temporary != null) temporary.delete();
            call.reject("Could not import this model: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void useModel(PluginCall call) {
        String kind = kind(call);
        if (kind == null) return;
        execute(() -> {
            Uri tree = folder(kind);
            String id = call.getString("id", "");
            if (tree == null) { call.reject("Choose the model folder first."); return; }
            try {
                // Never trust a document ID from JavaScript: match against actual granted children.
                boolean allowed = false;
                for (JSObject item : discoverModels(tree)) {
                    if (id.equals(item.getString("id"))) { allowed = true; break; }
                }
                if (!allowed) throw new IOException("The model is no longer in the linked folder. Refresh the list.");
                importUri(call, DocumentsContract.buildDocumentUriUsingTree(tree, id));
            } catch (Exception error) {
                call.reject("Could not use this model: " + error.getMessage(), error);
            }
        });
    }

    private File importsDirectory() throws IOException {
        File directory = new File(getContext().getCacheDir(), "eden-imports");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Could not prepare model import.");
        return directory;
    }

    @ActivityCallback
    private void modelChosen(PluginCall call, ActivityResult result) {
        pickerOpen.set(false);
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject cancelled = new JSObject(); cancelled.put("cancelled", true); call.resolve(cancelled); return;
        }
        // Keep any persistable document read grant before the async worker opens
        // the chosen file. Some Samsung providers revoke an unpersisted grant.
        if ((data.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0) {
            try {
                getContext().getContentResolver().takePersistableUriPermission(
                    data.getData(), Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (SecurityException | IllegalArgumentException ignored) {
                // Transient picker grants still work; do not reject those files.
            }
        }
        execute(() -> importUri(call, data.getData()));
    }

    @PluginMethod
    public void releaseModel(PluginCall call) {
        execute(() -> {
            try {
                String token = call.getString("token", "");
                File file = GlbImport.temporaryFile(importsDirectory(), token);
                if (file.exists() && !file.delete()) throw new IOException("Could not remove temporary model.");
                call.resolve();
            } catch (Exception error) { call.reject("Could not finish model import cleanup.", error); }
        });
    }
}
