package ls.sn.keiko;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;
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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(KeikoShell.class);
        registerPlugin(NoWebViewPlugin.class);
        config = configFor(Uri.parse(Server.origin(this)));
        if (savedInstanceState != null || isFromRecents(getIntent())) setIntent(new Intent());
        super.onCreate(null);
    }

    @Override
    protected void load() {
        if (chromium() < OLDEST_CHROMIUM) {
            setContentView(R.layout.no_webview);
            return;
        }
        super.load();
        bridge.setWebViewClient(new KeikoWebViewClient(bridge));
    }

    @Override
    public void onStop() {
        super.onStop();
        if (bridge != null) CookieManager.getInstance().flush();
    }

    private CapConfig configFor(Uri origin) {
        try {
            return new CapConfig.Builder(this)
                .setAndroidScheme(origin.getScheme())
                .setHostname(origin.getAuthority())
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
