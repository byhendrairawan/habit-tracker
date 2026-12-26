package id.habittracker.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Jembatan aplikasi web <-> widget layar beranda.
 * update(): simpan ringkasan hari ini lalu gambar ulang widget.
 * takePending(): ambil (dan kosongkan) antrean centangan yang dibuat dari widget.
 * takeShortcut(): kebiasaan dari pintasan ikon yang baru ditekan.
 */
@CapacitorPlugin(name = "HabitWidget")
public class HabitWidgetPlugin extends Plugin {

    static final String PREFS = "habit_widget";
    static final String KEY_SNAPSHOT = "snapshot";
    static final String KEY_PENDING = "pending";
    /** Pintasan terakhir yang dipasang, supaya tidak dipasang ulang pada setiap centang. */
    static final String KEY_QUICK = "quick";
    static final String EXTRA_LOG = "id.habittracker.app.LOG_HABIT";

    private String shortcut;

    @Override
    public void load() {
        keepShortcut(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        keepShortcut(intent);
    }

    /** Dibuka lagi dari daftar aplikasi terakhir membawa intent lama: itu bukan tekanan baru. */
    private void keepShortcut(Intent intent) {
        if (intent == null || !intent.hasExtra(EXTRA_LOG)) return;
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) shortcut = intent.getStringExtra(EXTRA_LOG);
        intent.removeExtra(EXTRA_LOG);
    }

    @PluginMethod
    public void takeShortcut(PluginCall call) {
        JSObject ret = new JSObject();
        if (shortcut != null) ret.put("habitId", shortcut);
        shortcut = null;
        call.resolve(ret);
    }

    private static void setShortcuts(Context c, String json) {
        try {
            JSONArray quick = new JSONObject(json).optJSONArray("quick");
            String key = quick == null ? "[]" : quick.toString();
            if (key.equals(prefs(c).getString(KEY_QUICK, "[]"))) return;
            List<ShortcutInfoCompat> list = new ArrayList<>();
            for (int i = 0; quick != null && i < quick.length() && i < 4; i++) {
                JSONObject h = quick.getJSONObject(i);
                String label = h.optString("label");
                if (label.isEmpty()) continue;
                Intent open = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).putExtra(EXTRA_LOG, h.optString("id"));
                list.add(new ShortcutInfoCompat.Builder(c, "h" + i + "-" + h.optString("id")).setShortLabel(label).setIcon(IconCompat.createWithResource(c, R.drawable.ic_shortcut_check)).setIntent(open).build());
            }
            if (ShortcutManagerCompat.setDynamicShortcuts(c, list)) prefs(c).edit().putString(KEY_QUICK, key).apply();
        } catch (Exception ignored) {
            // peluncur tidak mendukung pintasan: widget dan aplikasi tetap jalan
        }
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void update(PluginCall call) {
        String json = call.getString("json", "{}");
        Context c = getContext();
        prefs(c).edit().putString(KEY_SNAPSHOT, json).apply();
        HabitWidget.refreshAll(c);
        setShortcuts(c, json);
        call.resolve();
    }

    @PluginMethod
    public void takePending(PluginCall call) {
        Context c = getContext();
        SharedPreferences p = prefs(c);
        JSArray items = new JSArray();
        try {
            JSONArray arr = new JSONArray(p.getString(KEY_PENDING, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                JSObject it = new JSObject();
                it.put("habitId", o.optString("habitId"));
                it.put("date", o.optString("date"));
                it.put("one", o.optBoolean("one"));
                items.put(it);
            }
        } catch (Exception ignored) {
            // antrean rusak: buang saja
        }
        p.edit().putString(KEY_PENDING, "[]").apply();
        JSObject ret = new JSObject();
        ret.put("items", items);
        call.resolve(ret);
    }
}
