package ls.sn.keiko;

import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;
import com.getcapacitor.WebViewListener;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final int OLDEST_CHROMIUM = 111;
    private static final String PLUGINS = """
        {
          "SystemBars": { "initialViewportFitValueHint": "cover" },
          "CapacitorHttp": { "disabled": true },
          "CapacitorCookies": { "disabled": true }
        }
        """;
    private static final Pattern CHROMIUM = Pattern.compile("Chrome/(\\d+)");

    private Saves saves;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        saves = new Saves(this, savedInstanceState);
        registerPlugin(KeikoShell.class);
        registerPlugin(NoWebViewPlugin.class);
        if (savedInstanceState != null || isFromRecents(getIntent())) setIntent(new Intent());
        String library = Reminders.tappedLibrary(getIntent());
        if (library != null) setIntent(new Intent());
        Server.keepDefault(this);
        config = configFor(Uri.parse(Server.origin(this)), library == null ? null : "/?library=" + library);
        super.onCreate(null);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    }

    @Override
    protected void load() {
        if (chromium() < OLDEST_CHROMIUM) {
            setContentView(R.layout.no_webview);
            return;
        }
        super.load();
        bridge.setWebViewClient(new KeikoWebViewClient(bridge));
        bridge.getWebView().setWebChromeClient(new KeikoWebChromeClient(bridge));
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageStarted(WebView view) {
                    saves.pageStarted();
                }
            }
        );
        showTheme();
    }

    @Override
    public void onConfigurationChanged(Configuration changed) {
        super.onConfigurationChanged(changed);
        if (bridge != null) showTheme();
    }

    @Override
    public void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        saves.keep(state);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == Saves.DIALOG) saves.placeChosen(result == RESULT_OK && data != null ? data.getData() : null);
        else super.onActivityResult(request, result, data);
    }

    @Override
    public void onStop() {
        super.onStop();
        if (bridge != null) CookieManager.getInstance().flush();
    }

    Saves saves() {
        return saves;
    }

    private void showTheme() {
        AppliedTheme theme = AppliedTheme.last(this);
        if (theme == null) return;
        theme.show(this, bridge.getWebView());
        bridge.executeOnMainThread(() -> theme.show(this, bridge.getWebView()));
    }

    private CapConfig configFor(Uri origin, String startPath) {
        try {
            return new CapConfig.Builder(this)
                .setAndroidScheme(origin.getScheme())
                .setHostname(origin.getAuthority())
                .setStartPath(startPath)
                .setHTML5mode(true)
                .setResolveServiceWorkerRequests(false)
                .setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
                .setLoggingEnabled(BuildConfig.DEBUG)
                .setPluginsConfiguration(new JSONObject(PLUGINS))
                .create();
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static boolean isFromRecents(Intent intent) {
        return (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
    }

    private int chromium() {
        Matcher version = CHROMIUM.matcher(WebSettings.getDefaultUserAgent(this));
        return version.find() ? Integer.parseInt(version.group(1)) : 0;
    }
}
