package ls.sn.keiko;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.Logger;
import java.io.ByteArrayInputStream;
import java.util.Map;

public class KeikoWebViewClient extends BridgeWebViewClient {

    private final String authority;

    public KeikoWebViewClient(Bridge bridge) {
        super(bridge);
        authority = Uri.parse(Server.origin(bridge.getContext())).getAuthority();
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (isPhoneFile(request.getUrl())) return refused();
        boolean ownOrigin = isOwnOrigin(request.getUrl());
        boolean fromApk = ownOrigin && !isServerPath(request.getUrl());
        if (isDocument(request) && !fromApk) return refused();
        if (ownOrigin && !fromApk) return null;
        WebResourceResponse response = super.shouldInterceptRequest(view, request);
        return response == null && fromApk ? refused() : response;
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (isOwnOrigin(url) && isServerPath(url)) return true;
        boolean otherSite = "https".equals(url.getScheme()) && !authority.equals(url.getAuthority());
        if (!otherSite || !request.isForMainFrame()) return super.shouldOverrideUrlLoading(view, request);
        try {
            view.getContext().startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException e) {
            Logger.warn("No browser on this phone");
        }
        return true;
    }

    private boolean isOwnOrigin(Uri url) {
        return "https".equals(url.getScheme()) && authority.equals(url.getAuthority());
    }

    private static boolean isServerPath(Uri url) {
        String path = url.getPath();
        return path != null && (path.startsWith("/api/") || path.startsWith("/files/") || path.startsWith("/.well-known/"));
    }

    private static boolean isPhoneFile(Uri url) {
        String path = url.getPath();
        return path != null && path.startsWith("/_capacitor_");
    }

    private static boolean isDocument(WebResourceRequest request) {
        String scheme = request.getUrl().getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme)) return false;
        if (request.isForMainFrame()) return true;
        Map<String, String> headers = request.getRequestHeaders();
        if (headers == null) return false;
        for (Map.Entry<String, String> header : headers.entrySet()) {
            if ("Upgrade-Insecure-Requests".equalsIgnoreCase(header.getKey())) return true;
        }
        return false;
    }

    private static WebResourceResponse refused() {
        Map<String, String> headers = Map.of(
            "Content-Security-Policy",
            "sandbox; frame-ancestors 'none'",
            "Cache-Control",
            "no-store"
        );
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", headers, new ByteArrayInputStream(new byte[0]));
    }
}
