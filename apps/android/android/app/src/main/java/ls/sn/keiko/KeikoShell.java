package ls.sn.keiko;

import android.Manifest;
import android.content.ActivityNotFoundException;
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
import org.json.JSONObject;

@CapacitorPlugin(
    name = "KeikoShell",
    permissions = @Permission(alias = KeikoShell.LOCAL_NETWORK, strings = Manifest.permission.ACCESS_LOCAL_NETWORK)
)
public class KeikoShell extends Plugin {

    static final String LOCAL_NETWORK = "localNetwork";
    private static final int ANDROID_17 = 37;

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
        try {
            new CustomTabsIntent.Builder().build().launchUrl(getActivity(), Uri.parse(call.getString("url", "")));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser on this phone");
        }
    }

    private void check(PluginCall call, boolean mayAsk) {
        try {
            String url = Server.addressOf(call.getString("url", ""));
            if (mayAsk && localNetworkClosed() && Server.isLocal(url)) {
                requestPermissionForAlias(LOCAL_NETWORK, call, "localNetworkAnswered");
            } else {
                call.resolve(Server.check(url));
            }
        } catch (Server.Refusal refusal) {
            call.reject(refusal.getMessage(), refusal.code);
        }
    }

    private boolean localNetworkClosed() {
        return Build.VERSION.SDK_INT >= ANDROID_17 && getPermissionState(LOCAL_NETWORK) != PermissionState.GRANTED;
    }
}
