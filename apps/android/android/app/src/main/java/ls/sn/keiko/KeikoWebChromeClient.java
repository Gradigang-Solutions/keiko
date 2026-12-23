package ls.sn.keiko;

import android.content.Intent;
import android.net.Uri;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;

public class KeikoWebChromeClient extends BridgeWebChromeClient {

    public KeikoWebChromeClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> chosen, FileChooserParams asked) {
        return super.onShowFileChooser(view, chosen, androidKnows(asked.getAcceptTypes()) ? asked : new AnyFile(asked));
    }

    private static boolean androidKnows(String[] types) {
        for (String type : types) {
            if (type.startsWith(".") && MimeTypeMap.getSingleton().getMimeTypeFromExtension(type.substring(1)) == null) return false;
        }
        return true;
    }

    private static final class AnyFile extends FileChooserParams {

        private final FileChooserParams asked;

        private AnyFile(FileChooserParams asked) {
            this.asked = asked;
        }

        @Override
        public int getMode() {
            return asked.getMode();
        }

        @Override
        public String[] getAcceptTypes() {
            return new String[] { "*/*" };
        }

        @Override
        public boolean isCaptureEnabled() {
            return asked.isCaptureEnabled();
        }

        @Override
        public CharSequence getTitle() {
            return asked.getTitle();
        }

        @Override
        public String getFilenameHint() {
            return asked.getFilenameHint();
        }

        @Override
        public Intent createIntent() {
            return asked.createIntent().setType("*/*");
        }
    }
}
