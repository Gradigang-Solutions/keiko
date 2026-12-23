package ls.sn.keiko;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import android.widget.Toast;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.PluginCall;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

final class Saves {

    static final int DIALOG = 4201;

    private static final String CHOOSING = "keiko:save";
    private static final String SIZE = "keiko:saveSize";
    private static final int LONGEST_NAME = 80;
    private static final int LONGEST_EXTENSION = 10;

    private final Activity activity;
    private final File folder;
    private final Map<String, Long> sizes = new ConcurrentHashMap<>();
    private final Set<PluginCall> listening = ConcurrentHashMap.newKeySet();
    private String building;
    private String choosing;
    private PluginCall waiting;

    Saves(Activity activity, Bundle state) {
        this.activity = activity;
        folder = new File(activity.getCacheDir(), "saves");
        choosing = state == null ? null : state.getString(CHOOSING);
        if (choosing != null) sizes.put(choosing, state.getLong(SIZE));
        File[] left = folder.listFiles();
        if (left == null) return;
        for (File file : left) {
            if (!file.getName().equals(choosing)) file.delete();
        }
    }

    void keep(Bundle state) {
        if (choosing == null) return;
        state.putString(CHOOSING, choosing);
        state.putLong(SIZE, sizes.getOrDefault(choosing, 0L));
    }

    synchronized String start() throws IOException {
        if (building != null) drop(building);
        folder.mkdirs();
        String id = File.createTempFile("save", null, folder).getName();
        sizes.put(id, 0L);
        building = id;
        return id;
    }

    void add(String id, String piece) throws IOException {
        File file = started(id);
        byte[] bytes = Base64.decode(piece, Base64.DEFAULT);
        try (OutputStream out = new FileOutputStream(file, true)) {
            out.write(bytes);
        }
        sizes.merge(id, (long) bytes.length, Long::sum);
    }

    void drop(String id) {
        if (sizes.remove(id) != null) new File(folder, id).delete();
    }

    void choosePlace(PluginCall call, String id, String suggested) {
        try {
            started(id);
            if (choosing != null) throw new IOException("Another file is being saved");
            if (!claim(id)) throw new IOException("No such file");
            String name = plainName(suggested);
            Intent dialog = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(typeOf(name))
                .putExtra(Intent.EXTRA_TITLE, name);
            activity.startActivityForResult(dialog, DIALOG);
            choosing = id;
            waiting = call;
            listening.add(call);
        } catch (ActivityNotFoundException e) {
            drop(id);
            call.reject(e.getMessage());
        } catch (IOException e) {
            call.reject(e.getMessage());
        }
    }

    void pageStarted() {
        listening.clear();
    }

    void placeChosen(Uri place) {
        String id = choosing;
        PluginCall call = waiting;
        choosing = null;
        waiting = null;
        if (id == null) return;
        if (place == null) {
            drop(id);
            if (isHeard(call)) answer(call, false);
            return;
        }
        Context context = activity.getApplicationContext();
        new Thread(() -> {
            String failure = write(context.getContentResolver(), id, place);
            drop(id);
            boolean heard = isHeard(call);
            if (heard && failure == null) answer(call, true);
            else if (heard) call.reject(failure);
            else if (failure != null) tell(context);
        }).start();
    }

    private String write(ContentResolver resolver, String id, Uri place) {
        boolean opened = false;
        try (InputStream in = new FileInputStream(started(id)); OutputStream out = resolver.openOutputStream(place, "wt")) {
            if (out == null) throw new IOException("The chosen place refused the file");
            opened = true;
            byte[] buffer = new byte[64 * 1024];
            for (int count = in.read(buffer); count != -1; count = in.read(buffer)) out.write(buffer, 0, count);
            return null;
        } catch (IOException | RuntimeException e) {
            if (opened || isEmpty(resolver, place)) delete(resolver, place);
            return String.valueOf(e.getMessage());
        }
    }

    private synchronized boolean claim(String id) {
        if (!id.equals(building)) return false;
        building = null;
        return true;
    }

    private File started(String id) throws IOException {
        Long size = id == null ? null : sizes.get(id);
        if (size == null) throw new IOException("No such file");
        File file = new File(folder, id);
        if (!file.exists() || file.length() != size) throw new IOException("The file is incomplete");
        return file;
    }

    private boolean isHeard(PluginCall call) {
        return call != null && listening.remove(call);
    }

    private static void tell(Context context) {
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(context, R.string.save_failed, Toast.LENGTH_LONG).show());
    }

    private static void answer(PluginCall call, boolean saved) {
        JSObject answer = new JSObject();
        answer.put("saved", saved);
        call.resolve(answer);
    }

    private static boolean isEmpty(ContentResolver resolver, Uri place) {
        try (Cursor found = resolver.query(place, new String[] { OpenableColumns.SIZE }, null, null, null)) {
            return found != null && found.moveToFirst() && !found.isNull(0) && found.getLong(0) == 0;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static void delete(ContentResolver resolver, Uri place) {
        try {
            DocumentsContract.deleteDocument(resolver, place);
        } catch (IOException | RuntimeException e) {
            Logger.warn("An unfinished file could not be removed");
        }
    }

    private static String typeOf(String name) {
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        return type == null ? "application/octet-stream" : type;
    }

    private static String plainName(String suggested) {
        String name = suggested
            .replaceAll("[\\p{Cntrl}\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]", "")
            .replaceAll("[/\\\\:*?\"<>|]", "_")
            .replaceFirst("^[.\\s]+", "")
            .trim();
        int dot = name.lastIndexOf('.');
        String extension = dot > 0 && name.length() - dot <= LONGEST_EXTENSION ? name.substring(dot) : "";
        String base = name.substring(0, name.length() - extension.length());
        if (base.length() > LONGEST_NAME) {
            base = base.substring(0, Character.isHighSurrogate(base.charAt(LONGEST_NAME - 1)) ? LONGEST_NAME - 1 : LONGEST_NAME);
        }
        return base.isEmpty() ? "keiko" + extension : base + extension;
    }
}
