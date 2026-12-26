package id.habittracker.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/** Widget satu kebiasaan: satu ketukan menambah satu (atau mencentang langkah berikutnya). */
public class OneHabitWidget extends AppWidgetProvider {

    static String key(int widgetId) {
        return "one_" + widgetId;
    }

    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, OneHabitWidget.class))) render(c, m, id);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id);
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = HabitWidgetPlugin.prefs(c).edit();
        for (int id : ids) e.remove(key(id));
        e.apply();
    }

    private static JSONObject find(JSONArray list, String id) {
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o != null && id.equals(o.optString("id"))) return o;
        }
        return null;
    }

    static void render(Context c, AppWidgetManager m, int widgetId) {
        String id = HabitWidgetPlugin.prefs(c).getString(key(widgetId), "");
        JSONObject snap = HabitWidget.snapshot(c);
        Context l = HabitWidget.lang(c, snap);
        boolean fresh = HabitWidget.today(snap).equals(snap.optString("date"));
        JSONObject item = fresh ? find(snap.optJSONArray("items"), id) : null;
        JSONObject habit = find(snap.optJSONArray("habits"), id);

        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_one);
        boolean done = item != null && item.optBoolean("done");
        String sub;
        if (habit == null) sub = l.getString(R.string.w_pick);
        else if (!fresh) sub = l.getString(R.string.w_open);
        else if (item == null) sub = l.getString(R.string.w_off);
        else if (item.optDouble("goal", 1) > 1) {
            sub = l.getString(R.string.w_count, HabitWidget.num(item.optDouble("now")), HabitWidget.num(item.optDouble("goal")), item.optString("unit"));
        } else sub = l.getString(done ? R.string.w_yes : R.string.w_no);

        v.setTextViewText(R.id.o_name, habit == null ? l.getString(R.string.app_name) : habit.optString("label"));
        v.setTextViewText(R.id.o_sub, sub);
        v.setTextViewText(R.id.o_check, done ? "\u2713" : "");
        v.setInt(R.id.o_check, "setBackgroundResource", done ? R.drawable.widget_check_on : R.drawable.widget_check_off);
        PendingIntent tap;
        if (habit == null) {
            // Kebiasaannya dihapus atau diarsipkan: ketukan membuka pilihan lagi.
            Intent pick = new Intent(c, OneHabitConfig.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            tap = PendingIntent.getActivity(c, 5000 + widgetId, pick, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        } else if (item == null || done) {
            tap = HabitWidget.openApp(c);
        } else {
            Intent check = new Intent(c, HabitWidget.class).setAction(HabitWidget.ACTION_CHECK).putExtra(HabitWidget.EXTRA_ID, id).putExtra(HabitWidget.EXTRA_ONE, true);
            // Nomor negatif supaya tidak pernah sama dengan nomor baris widget daftar.
            tap = PendingIntent.getBroadcast(c, -1 - widgetId, check, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        }
        v.setOnClickPendingIntent(R.id.o_root, tap);
        m.updateAppWidget(widgetId, v);
    }
}
