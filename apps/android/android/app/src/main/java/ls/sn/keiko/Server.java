package ls.sn.keiko;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.IDN;
import java.net.InetAddress;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import javax.net.ssl.SSLException;
import org.json.JSONException;
import org.json.JSONObject;

final class Server {

    static final class Refusal extends Exception {

        final String code;

        private Refusal(String code, String message) {
            super(message);
            this.code = code;
        }
    }

    private static final String NONE = "https://keiko.invalid";
    private static final String CHOSEN = "server";
    private static final int TIMEOUT_MS = 10_000;
    private static final int LONGEST_ANSWER = 64 * 1024;

    private Server() {}

    static String chosen(Context context) {
        return preferences(context).getString(CHOSEN, BuildConfig.DEFAULT_SERVER);
    }

    static String origin(Context context) {
        String chosen = chosen(context);
        return chosen == null ? NONE : chosen;
    }

    static void choose(Context context, String url) {
        preferences(context).edit().putString(CHOSEN, url).commit();
    }

    static String addressOf(String given) throws Refusal {
        String text = given.trim();
        Uri uri = Uri.parse(text.contains("://") ? text : "https://" + text);
        if (!"https".equalsIgnoreCase(uri.getScheme())) throw new Refusal("insecure", "Not an https address");
        String host = uri.getHost();
        if (host == null || host.isEmpty()) throw new Refusal("unreachable", "No host in the address");
        try {
            String port = uri.getPort() == -1 || uri.getPort() == 443 ? "" : ":" + uri.getPort();
            return "https://" + IDN.toASCII(host).toLowerCase(Locale.ROOT) + port;
        } catch (IllegalArgumentException e) {
            throw new Refusal("unreachable", "Not a host name");
        }
    }

    static boolean isLocal(String url) {
        try {
            for (InetAddress address : InetAddress.getAllByName(Uri.parse(url).getHost())) {
                if (isLocal(address)) return true;
            }
        } catch (UnknownHostException e) {
            return false;
        }
        return false;
    }

    static JSObject check(String url) throws Refusal {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url + "/api/version").openConnection();
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            if (connection.getResponseCode() != 200) throw new Refusal("notKeiko", "Answered " + connection.getResponseCode());
            JSONObject answer = new JSONObject(read(connection.getInputStream()));
            if (!answer.has("version")) throw new Refusal("notKeiko", "No version in the answer");
            JSObject found = new JSObject();
            found.put("url", url);
            found.put("version", textOf(answer, "version"));
            found.put("app", textOf(answer, "app"));
            return found;
        } catch (SSLException e) {
            throw new Refusal("insecure", e.getMessage());
        } catch (IOException e) {
            throw new Refusal("unreachable", e.getMessage());
        } catch (JSONException e) {
            throw new Refusal("notKeiko", "Not JSON");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("keiko", Context.MODE_PRIVATE);
    }

    private static boolean isLocal(InetAddress address) {
        byte[] bytes = address.getAddress();
        boolean shared = bytes.length == 4 && (bytes[0] & 0xff) == 100 && (bytes[1] & 0xc0) == 64;
        boolean uniqueLocal = bytes.length == 16 && (bytes[0] & 0xfe) == 0xfc;
        return shared || uniqueLocal || address.isSiteLocalAddress() || address.isLinkLocalAddress();
    }

    private static Object textOf(JSONObject answer, String key) throws JSONException {
        return answer.isNull(key) ? JSONObject.NULL : answer.getString(key);
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        for (int count = in.read(buffer); count != -1 && out.size() < LONGEST_ANSWER; count = in.read(buffer)) {
            out.write(buffer, 0, count);
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
}
