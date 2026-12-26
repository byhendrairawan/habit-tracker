package id.habittracker.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.ListView;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Pilihan kebiasaan saat widget satu kebiasaan dipasang atau diatur ulang. */
public class OneHabitConfig extends AppCompatActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        Intent result = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        // Ditutup tanpa memilih: widget tidak jadi dipasang.
        setResult(RESULT_CANCELED, result);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        JSONObject snap = HabitWidget.snapshot(this);
        Context l = HabitWidget.lang(this, snap);
        setTitle(l.getString(R.string.w_choose));

        List<String> ids = new ArrayList<>();
        List<String> names = new ArrayList<>();
        JSONArray habits = snap.optJSONArray("habits");
        for (int i = 0; habits != null && i < habits.length(); i++) {
            JSONObject h = habits.optJSONObject(i);
            if (h == null) continue;
            ids.add(h.optString("id"));
            names.add(h.optString("label"));
        }
        if (ids.isEmpty()) {
            TextView empty = new TextView(this);
            int pad = Math.round(24 * getResources().getDisplayMetrics().density);
            empty.setPadding(pad, pad / 2, pad, pad);
            empty.setTextSize(16);
            empty.setText(l.getString(R.string.w_nohabit));
            setContentView(empty);
            return;
        }
        ListView list = new ListView(this);
        list.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, names));
        list.setOnItemClickListener((parent, view, i, rowId) -> {
            HabitWidgetPlugin.prefs(this).edit().putString(OneHabitWidget.key(widgetId), ids.get(i)).apply();
            OneHabitWidget.render(this, AppWidgetManager.getInstance(this), widgetId);
            setResult(RESULT_OK, result);
            finish();
        });
        setContentView(list);
    }
}
