package id.habittracker.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(HabitWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        applySystemFontScale();
    }

    /** Ikuti ukuran huruf sistem Android (dibatasi 85–130% agar tata letak tetap rapi). */
    private void applySystemFontScale() {
        if (bridge == null || bridge.getWebView() == null) return;
        float scale = getResources().getConfiguration().fontScale;
        int zoom = Math.round(Math.max(0.85f, Math.min(1.3f, scale)) * 100);
        bridge.getWebView().getSettings().setTextZoom(zoom);
    }
}
