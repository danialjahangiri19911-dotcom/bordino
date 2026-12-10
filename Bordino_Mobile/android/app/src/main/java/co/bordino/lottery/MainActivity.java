package co.bordino.lottery;

import android.os.Build;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Native features the site (lottery.bordino.co) can call through window.Capacitor.Plugins.
        registerPlugin(BordinoPushPlugin.class);
        registerPlugin(BordinoAdsPlugin.class);
        registerPlugin(BazaarBillingPlugin.class);
        super.onCreate(savedInstanceState);
        // Picked files reach the page as readable copies (see PickedFileChromeClient). Set here, while the
        // activity is still being created: the client registers its activity-result launchers.
        getBridge().getWebView().setWebChromeClient(new PickedFileChromeClient(getBridge()));
        hideStatusBar();
    }

    // App 1.8: full screen. The status bar (clock, battery, signal) stays hidden; a swipe down from the top
    // shows it for a moment. Android 11+ only: there it is a plain inset change and the keyboard still
    // resizes the page. Older Android can only hide it with FLAG_FULLSCREEN, which stops the page from
    // resizing for the keyboard (inputs end up under it), so those phones keep the bar.
    private void hideStatusBar() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.statusBars());
    }

    // Coming back from the gallery, Bazaar's payment screen or another app can bring the bar back.
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideStatusBar();
    }
}
