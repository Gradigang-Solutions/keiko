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

public class KeikoWebViewClient extends BridgeWebViewClient {

    private final String authority;

    public KeikoWebViewClient(Bridge bridge) {
        super(bridge);
        authority = Uri.parse(Server.origin(bridge.getContext())).getAuthority();
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String path = request.getUrl().getPath();
        boolean fromServer =
            path != null && (path.startsWith("/api/") || path.startsWith("/files/") || path.startsWith("/.well-known/"));
        if (fromServer && authority.equals(request.getUrl().getAuthority())) return null;
        return super.shouldInterceptRequest(view, request);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        boolean otherSite = "https".equals(url.getScheme()) && !authority.equals(url.getAuthority());
        if (!otherSite || !request.isForMainFrame()) return super.shouldOverrideUrlLoading(view, request);
        try {
            view.getContext().startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException e) {
            Logger.warn("No browser on this phone");
        }
        return true;
    }
}
