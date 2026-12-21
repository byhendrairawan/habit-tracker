package id.habittracker.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Jembatan aplikasi web <-> widget layar beranda.
 * update(): simpan ringkasan hari ini lalu gambar ulang widget.
 * takePending(): ambil (dan kosongkan) antrean centangan yang dibuat dari widget.
 */
@CapacitorPlugin(name = "HabitWidget")
public class HabitWidgetPlugin extends Plugin {

    static final String PREFS = "habit_widget";
    static final String KEY_SNAPSHOT = "snapshot";
    static final String KEY_PENDING = "pending";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void update(PluginCall call) {
        String json = call.getString("json", "{}");
        Context c = getContext();
        prefs(c).edit().putString(KEY_SNAPSHOT, json).apply();
        HabitWidget.refreshAll(c);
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
