package ls.sn.keiko;

import android.content.Context;
import android.content.res.Resources;
import android.os.Build;
import android.webkit.WebView;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import java.util.Collections;
import java.util.Locale;

final class SystemColors {

    private static final String[] RANGES = { "accent1", "accent2", "accent3", "neutral1", "neutral2" };
    private static final int[] SHADES = { 0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000 };

    private final WebView page;
    private final String origin;
    private ScriptHandler script;
    private String given;

    SystemColors(WebView page, String origin) {
        this.page = page;
        this.origin = origin;
    }

    JSObject giveChanged() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return null;
        JSObject colors = read(page.getContext());
        String next = colors.toString();
        if (next.equals(given)) return null;
        if (script != null) script.remove();
        script = WebViewCompat.addDocumentStartJavaScript(
            page,
            "globalThis.KeikoSystemColors = " + next,
            Collections.singleton(origin)
        );
        given = next;
        return colors;
    }

    private static JSObject read(Context context) {
        Resources resources = context.getResources();
        JSObject colors = new JSObject();
        for (String range : RANGES) {
            for (int shade : SHADES) {
                String name = "system_" + range + "_" + shade;
                int id = resources.getIdentifier(name, "color", "android");
                if (id == 0) continue;
                int color = resources.getColor(id, context.getTheme());
                colors.put(name, String.format(Locale.ROOT, "#%06x", color & 0xffffff));
            }
        }
        return colors;
    }
}
