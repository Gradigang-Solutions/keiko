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
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;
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
    private static final int TIMEOUT_MS = 5_000;
    private static final int LIMIT_MS = 10_000;
    private static final int LONGEST_ANSWER = 64 * 1024;

    private static final Pattern NAME = Pattern.compile("(?:[a-z0-9_-]+\\.)*[a-z][a-z0-9_-]*");
    private static final Pattern IPV4 = Pattern.compile("(?:(?:0|[1-9]\\d{0,2})\\.){3}(?:0|[1-9]\\d{0,2})");

    private Server() {}

    static String chosen(Context context) {
        return preferences(context).getString(CHOSEN, BuildConfig.DEFAULT_SERVER);
    }

    static String origin(Context context) {
        String chosen = chosen(context);
        return chosen == null ? NONE : chosen;
    }

    static void keepDefault(Context context) {
        if (BuildConfig.DEFAULT_SERVER != null && !preferences(context).contains(CHOSEN)) {
            choose(context, BuildConfig.DEFAULT_SERVER);
        }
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
            String name = IDN.toASCII(host.replaceFirst("\\.$", "")).toLowerCase(Locale.ROOT);
            if (!NAME.matcher(name).matches() && !IPV4.matcher(name).matches()) {
                throw new Refusal("unreachable", "Not a host name");
            }
            String port = uri.getPort() == -1 || uri.getPort() == 443 ? "" : ":" + uri.getPort();
            return "https://" + name + port;
        } catch (IllegalArgumentException e) {
            throw new Refusal("unreachable", "Not a host name");
        }
    }

    static JSObject check(String url, boolean stopIfLocal) throws Refusal {
        AtomicReference<HttpURLConnection> connection = new AtomicReference<>();
        AtomicBoolean over = new AtomicBoolean();
        FutureTask<JSObject> answer = new FutureTask<>(() -> stopIfLocal && isLocal(url) ? null : ask(url, connection, over));
        new Thread(answer).start();
        try {
            return answer.get(LIMIT_MS, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            throw new Refusal("unreachable", "No answer in time");
        } catch (ExecutionException e) {
            if (e.getCause() instanceof Refusal) throw (Refusal) e.getCause();
            throw new Refusal("unreachable", String.valueOf(e.getCause()));
        } catch (InterruptedException e) {
            throw new Refusal("unreachable", "Interrupted");
        } finally {
            over.set(true);
            HttpURLConnection opened = connection.get();
            if (opened != null) opened.disconnect();
        }
    }

    private static JSObject ask(String url, AtomicReference<HttpURLConnection> opened, AtomicBoolean over)
        throws Refusal {
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(url + "/api/version").openConnection();
            opened.set(connection);
            if (over.get()) throw new Refusal("unreachable", "No answer in time");
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            int status = connection.getResponseCode();
            if (status != 200) throw new Refusal(status >= 500 ? "unreachable" : "notKeiko", "Answered " + status);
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
        } catch (JSONException | StackOverflowError e) {
            throw new Refusal("notKeiko", "Not JSON");
        }
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("keiko", Context.MODE_PRIVATE);
    }

    static boolean isLocal(String url) {
        String host = Uri.parse(url).getHost();
        if (host != null && host.endsWith(".local")) return true;
        try {
            for (InetAddress address : InetAddress.getAllByName(host)) {
                if (isLocal(address)) return true;
            }
        } catch (UnknownHostException e) {
            return false;
        }
        return false;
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
