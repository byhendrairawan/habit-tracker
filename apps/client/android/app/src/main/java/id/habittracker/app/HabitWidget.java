package id.habittracker.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Widget "Hari ini": cincin progres sederhana dan hingga 4 kebiasaan yang bisa dicentang. */
public class HabitWidget extends AppWidgetProvider {

    static final String ACTION_CHECK = "id.habittracker.app.WIDGET_CHECK";
    static final String EXTRA_ID = "habitId";
    private static final int[] ROWS = { R.id.w_row0, R.id.w_row1, R.id.w_row2, R.id.w_row3 };
    private static final int[] NAMES = { R.id.w_name0, R.id.w_name1, R.id.w_name2, R.id.w_name3 };
    private static final int[] CHECKS = { R.id.w_check0, R.id.w_check1, R.id.w_check2, R.id.w_check3 };

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, HabitWidget.class));
        for (int id : ids) render(c, m, id);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (!ACTION_CHECK.equals(intent.getAction())) return;
        String habitId = intent.getStringExtra(EXTRA_ID);
        if (habitId == null) return;
        SharedPreferences p = HabitWidgetPlugin.prefs(c);
        try {
            JSONObject snap = new JSONObject(p.getString(HabitWidgetPlugin.KEY_SNAPSHOT, "{}"));
            if (!today().equals(snap.optString("date"))) {
                // Hari sudah berganti tetapi widget masih menampilkan daftar kemarin: gambar ulang, jangan diam saja.
                refreshAll(c);
                return;
            }
            JSONArray items = snap.optJSONArray("items");
            boolean changed = false;
            for (int i = 0; items != null && i < items.length(); i++) {
                JSONObject it = items.getJSONObject(i);
                if (habitId.equals(it.optString("id")) && !it.optBoolean("done")) {
                    it.put("done", true);
                    snap.put("done", snap.optInt("done") + 1);
                    // Kebiasaan fleksibel (sekian kali per minggu) baru ikut dihitung setelah selesai.
                    if (it.optBoolean("flexible")) {
                        it.put("flexible", false);
                        snap.put("total", snap.optInt("total") + 1);
                    }
                    changed = true;
                }
            }
            if (!changed) return;
            JSONArray pending = new JSONArray(p.getString(HabitWidgetPlugin.KEY_PENDING, "[]"));
            JSONObject q = new JSONObject();
            q.put("habitId", habitId);
            q.put("date", today());
            pending.put(q);
            p.edit().putString(HabitWidgetPlugin.KEY_SNAPSHOT, snap.toString()).putString(HabitWidgetPlugin.KEY_PENDING, pending.toString()).apply();
        } catch (Exception ignored) {
            return;
        }
        refreshAll(c);
    }

    static void render(Context c, AppWidgetManager m, int widgetId) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_habit);
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.w_header, PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));

        int done = 0;
        int total = 0;
        JSONArray items = null;
        try {
            JSONObject snap = new JSONObject(HabitWidgetPlugin.prefs(c).getString(HabitWidgetPlugin.KEY_SNAPSHOT, "{}"));
            if (today().equals(snap.optString("date"))) {
                done = snap.optInt("done");
                total = snap.optInt("total");
                items = snap.optJSONArray("items");
            }
        } catch (Exception ignored) {
            // belum ada data: tampilkan ajakan membuka aplikasi
        }
        int pct = total > 0 ? Math.round(done * 100f / total) : 0;
        v.setTextViewText(R.id.w_count, total > 0 ? done + " dari " + total + " selesai" : items != null && items.length() > 0 ? "Tidak ada yang wajib hari ini" : "Buka aplikasi untuk memulai");
        v.setTextViewText(R.id.w_pct, pct + "%");
        v.setProgressBar(R.id.w_progress, 100, pct, false);

        int shown = 0;
        for (int i = 0; i < ROWS.length; i++) {
            JSONObject it = items != null && i < items.length() ? items.optJSONObject(i) : null;
            if (it == null) {
                v.setViewVisibility(ROWS[i], View.GONE);
                continue;
            }
            shown++;
            boolean isDone = it.optBoolean("done");
            v.setViewVisibility(ROWS[i], View.VISIBLE);
            v.setTextViewText(NAMES[i], it.optString("label"));
            v.setTextViewText(CHECKS[i], isDone ? "\u2713" : "");
            v.setInt(CHECKS[i], "setBackgroundResource", isDone ? R.drawable.widget_check_on : R.drawable.widget_check_off);
            Intent check = new Intent(c, HabitWidget.class).setAction(ACTION_CHECK).putExtra(EXTRA_ID, it.optString("id"));
            PendingIntent pi = PendingIntent.getBroadcast(c, 100 + widgetId * 10 + i, check, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            v.setOnClickPendingIntent(ROWS[i], isDone ? PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT) : pi);
        }
        v.setViewVisibility(R.id.w_empty, shown == 0 && total > 0 ? View.VISIBLE : View.GONE);
        m.updateAppWidget(widgetId, v);
    }
}
