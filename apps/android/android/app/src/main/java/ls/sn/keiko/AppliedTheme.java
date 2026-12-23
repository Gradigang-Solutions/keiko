package ls.sn.keiko;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.util.regex.Pattern;

final class AppliedTheme {

    private static final String PAPER = "paper";
    private static final String DARK = "dark";
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9]{1,64}");
    private static final Pattern COLOR = Pattern.compile("#[0-9A-Fa-f]{6}");

    private final int paper;
    private final boolean dark;

    private AppliedTheme(int paper, boolean dark) {
        this.paper = paper;
        this.dark = dark;
    }

    static AppliedTheme last(Context context) {
        SharedPreferences kept = preferences(context);
        return kept.contains(PAPER) ? new AppliedTheme(kept.getInt(PAPER, 0), kept.getBoolean(DARK, false)) : null;
    }

    static AppliedTheme choose(Activity activity, String id, String paper, boolean dark) {
        if (!ID.matcher(id).matches()) throw new IllegalArgumentException("Not a theme");
        if (!COLOR.matcher(paper).matches()) throw new IllegalArgumentException("Not a colour");
        int splash = activity.getResources().getIdentifier("Splash_" + id, "style", activity.getPackageName());
        if (splash == 0) throw new IllegalArgumentException("Not a theme");
        AppliedTheme theme = new AppliedTheme(Color.parseColor(paper), dark);
        preferences(activity).edit().putInt(PAPER, theme.paper).putBoolean(DARK, dark).apply();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) activity.getSplashScreen().setSplashScreenTheme(splash);
        return theme;
    }

    void show(Activity activity, WebView page) {
        Window window = activity.getWindow();
        window.getDecorView().setBackgroundColor(paper);
        page.setBackgroundColor(paper);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(!dark);
        bars.setAppearanceLightNavigationBars(!dark);
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("theme", Context.MODE_PRIVATE);
    }
}
