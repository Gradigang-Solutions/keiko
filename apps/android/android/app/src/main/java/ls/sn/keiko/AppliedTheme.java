package ls.sn.keiko;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.TypedArray;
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
    private static final String SPLASH = "splash";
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
        if (!kept.contains(PAPER)) return null;
        int paper = splashPaper(context, kept.getString(SPLASH, ""), kept.getInt(PAPER, 0));
        return new AppliedTheme(paper, kept.getBoolean(DARK, false));
    }

    static AppliedTheme choose(Activity activity, String id, String paper, boolean dark) {
        if (!ID.matcher(id).matches()) throw new IllegalArgumentException("Not a theme");
        if (!COLOR.matcher(paper).matches()) throw new IllegalArgumentException("Not a colour");
        int splash = splashNamed(activity, id);
        if (splash == 0) throw new IllegalArgumentException("Not a theme");
        AppliedTheme theme = new AppliedTheme(Color.parseColor(paper), dark);
        preferences(activity).edit().putInt(PAPER, theme.paper).putBoolean(DARK, dark).putString(SPLASH, id).apply();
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

    private static int splashNamed(Context context, String id) {
        return context.getResources().getIdentifier("Splash_" + id, "style", context.getPackageName());
    }

    private static int splashPaper(Context context, String id, int otherwise) {
        int splash = splashNamed(context, id);
        if (splash == 0 || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return otherwise;
        TypedArray style = context.obtainStyledAttributes(
            splash,
            new int[] { android.R.attr.windowSplashScreenBackground }
        );
        int paper = style.getColor(0, otherwise);
        style.recycle();
        return paper;
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("theme", Context.MODE_PRIVATE);
    }
}
