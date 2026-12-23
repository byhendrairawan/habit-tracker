package id.habittracker.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(HabitWidgetPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        applySystemFontScale();
        handleBack();
    }

    /**
     * Tombol/gestur Kembali: web menutup dialog teratas atau pulang ke Hari Ini lebih dulu (window.habitBack).
     * Bila tidak ada yang perlu ditutup, aplikasi diletakkan di latar belakang, bukan dimatikan.
     */
    private void handleBack() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge == null || bridge.getWebView() == null) {
                    moveTaskToBack(true);
                    return;
                }
                bridge.getWebView().evaluateJavascript("!!(window.habitBack && window.habitBack())", handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
            }
        });
    }

    /** Ikuti ukuran huruf sistem Android (dibatasi 85–130% agar tata letak tetap rapi). */
    private void applySystemFontScale() {
        if (bridge == null || bridge.getWebView() == null) return;
        float scale = getResources().getConfiguration().fontScale;
        int zoom = Math.round(Math.max(0.85f, Math.min(1.3f, scale)) * 100);
        bridge.getWebView().getSettings().setTextZoom(zoom);
    }
}
