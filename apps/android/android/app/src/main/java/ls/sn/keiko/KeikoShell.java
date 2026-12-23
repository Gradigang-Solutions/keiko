package ls.sn.keiko;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.browser.customtabs.CustomTabsIntent;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "KeikoShell",
    permissions = @Permission(alias = KeikoShell.LOCAL_NETWORK, strings = Manifest.permission.ACCESS_LOCAL_NETWORK)
)
public class KeikoShell extends Plugin {

    static final String LOCAL_NETWORK = "localNetwork";
    private static final int ANDROID_17 = 37;

    private final AtomicReference<String> signInLink = new AtomicReference<>();

    @PluginMethod
    public void info(PluginCall call) {
        String server = Server.chosen(getContext());
        JSObject info = new JSObject();
        info.put("server", server == null ? JSONObject.NULL : server);
        info.put("app", BuildConfig.APP);
        info.put("version", BuildConfig.VERSION_NAME);
        call.resolve(info);
    }

    @PluginMethod
    public void checkServer(PluginCall call) {
        new Thread(() -> check(call, true)).start();
    }

    @PermissionCallback
    private void localNetworkAnswered(PluginCall call) {
        new Thread(() -> check(call, false)).start();
    }

    @PluginMethod
    public void useServer(PluginCall call) {
        try {
            Server.choose(getContext(), Server.addressOf(call.getString("url", "")));
            call.resolve();
            getActivity().runOnUiThread(() -> getActivity().recreate());
        } catch (Server.Refusal refusal) {
            call.reject(refusal.getMessage(), refusal.code);
        }
    }

    @PluginMethod
    public void openBrowser(PluginCall call) {
        Uri url = Uri.parse(call.getString("url", "")).normalizeScheme();
        if (!"https".equals(url.getScheme()) || url.getHost() == null || url.getHost().isEmpty()) {
            call.reject("Not an https address", "insecure");
            return;
        }
        try {
            new CustomTabsIntent.Builder().build().launchUrl(getActivity(), url);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser on this phone");
        }
    }

    @PluginMethod
    public void takeSignInLink(PluginCall call) {
        String link = signInLink.getAndSet(null);
        JSObject taken = new JSObject();
        taken.put("link", link == null ? JSONObject.NULL : link);
        call.resolve(taken);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        Uri link = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || link == null) return;
        if (!BuildConfig.APP.equals(link.getScheme()) || !"signed-in".equals(link.getHost())) return;
        signInLink.set(link.toString());
        notifyListeners("signInLink", new JSObject());
    }

    private void check(PluginCall call, boolean mayAsk) {
        try {
            String url = Server.addressOf(call.getString("url", ""));
            JSObject found = Server.check(url, mayAsk && localNetworkClosed());
            if (found == null) {
                requestPermissionForAlias(LOCAL_NETWORK, call, "localNetworkAnswered");
            } else {
                call.resolve(found);
            }
        } catch (Server.Refusal refusal) {
            call.reject(refusal.getMessage(), refusal.code);
        } catch (RuntimeException e) {
            call.reject(String.valueOf(e.getMessage()), "unreachable");
        }
    }

    private boolean localNetworkClosed() {
        return Build.VERSION.SDK_INT >= ANDROID_17 && getPermissionState(LOCAL_NETWORK) != PermissionState.GRANTED;
    }
}
