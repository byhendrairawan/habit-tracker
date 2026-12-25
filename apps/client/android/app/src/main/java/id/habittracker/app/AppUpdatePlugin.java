package id.habittracker.app;

import android.app.ActivityManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Pembaruan dari dalam aplikasi: unduh APK dari repo publik khusus unduhan, lalu pasang lewat PackageInstaller.
 * Sistem menolak APK yang kunci tanda tangannya berbeda dari aplikasi yang terpasang.
 * Android 12+: setelah arm(), versi baru dipasang tanpa dialog saat aplikasi masuk latar belakang.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String BASE = "https://github.com/byhendrairawan/habit-tracker-unduhan/releases/download/v";
    private static final String APK = "/HabitTracker.apk";
    private static final long BACKGROUND_DELAY_MS = 4000;
    private static PluginCall installCall;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private String armed;
    private final Runnable backgroundInstall = this::installInBackground;

    private File apk(String version) {
        return new File(new File(getContext().getCacheDir(), "update"), "HabitTracker-" + version + ".apk");
    }

    private static String versionOf(PluginCall call) {
        String v = call.getString("version", "");
        if (v != null && v.matches("\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}")) return v;
        call.reject("Versi tidak valid");
        return null;
    }

    private boolean allowed() {
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    /** APK utuh, milik aplikasi ini, dan lebih baru dari yang terpasang. */
    private boolean usable(File f) {
        try {
            if (!f.isFile()) return false;
            PackageInfo next = getContext().getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
            PackageInfo now = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            return next != null && next.packageName.equals(now.packageName) && code(next) > code(now);
        } catch (Exception e) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static long code(PackageInfo p) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? p.getLongVersionCode() : p.versionCode;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("silent", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S);
        r.put("allowed", allowed());
        call.resolve(r);
    }

    @PluginMethod
    public void openPermission(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
        try {
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Buka Pengaturan Android, lalu izinkan Habitku memasang aplikasi");
        }
    }

    @PluginMethod
    public void openNotifications(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        try {
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Buka Pengaturan Android, lalu izinkan notifikasi untuk Habitku");
        }
    }

    @PluginMethod
    public void download(PluginCall call) {
        String version = versionOf(call);
        if (version == null) return;
        io.execute(() -> {
            File target = apk(version);
            if (usable(target)) {
                call.resolve();
                return;
            }
            File dir = target.getParentFile();
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            dir.mkdirs();
            File part = new File(dir, "unduhan.part");
            try {
                fetch(new URL(BASE + version + APK), part);
                if (!usable(part)) throw new IOException("Berkas pembaruan tidak cocok");
                if (!part.renameTo(target)) throw new IOException("Penyimpanan tidak bisa ditulis");
                call.resolve();
            } catch (Exception e) {
                part.delete();
                call.reject(e instanceof java.net.UnknownHostException ? "Tidak ada koneksi internet" : String.valueOf(e.getMessage()));
            }
        });
    }

    private void fetch(URL url, File out) throws IOException {
        HttpURLConnection c = (HttpURLConnection) url.openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            long total = c.getContentLengthLong();
            long done = 0;
            int last = -1;
            byte[] buf = new byte[64 * 1024];
            try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(out)) {
                for (int n; (n = in.read(buf)) > 0; ) {
                    o.write(buf, 0, n);
                    done += n;
                    int pct = total > 0 ? (int) (done * 100 / total) : 0;
                    if (pct != last) {
                        last = pct;
                        JSObject p = new JSObject();
                        p.put("percent", pct);
                        notifyListeners("progress", p);
                    }
                }
            }
            if (total > 0 && done != total) throw new IOException("Unduhan terputus");
        } finally {
            c.disconnect();
        }
    }

    @PluginMethod
    public void arm(PluginCall call) {
        String version = versionOf(call);
        if (version == null) return;
        armed = version;
        call.resolve();
    }

    @PluginMethod
    public void disarm(PluginCall call) {
        armed = null;
        call.resolve();
    }

    /** Dari tombol Pasang: sistem menampilkan dialognya, lengkap dengan tombol Buka setelah selesai. */
    @PluginMethod
    public void install(PluginCall call) {
        String version = versionOf(call);
        if (version == null) return;
        installCall = call;
        io.execute(() -> commit(apk(version), true));
    }

    static void onInstallFailed(String message) {
        PluginCall call = installCall;
        installCall = null;
        if (call != null) call.reject(message == null ? "Sistem menolak pemasangan" : message);
    }

    @Override
    protected void handleOnStop() {
        if (armed != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) main.postDelayed(backgroundInstall, BACKGROUND_DELAY_MS);
    }

    @Override
    protected void handleOnStart() {
        main.removeCallbacks(backgroundInstall);
    }

    @Override
    protected void handleOnDestroy() {
        main.removeCallbacks(backgroundInstall);
        io.shutdown();
    }

    private void installInBackground() {
        String version = armed;
        if (version == null || !allowed() || childActivityOpen() || getBridge().getWebView() == null) return;
        // Formulir atau timer yang masih terbuka tidak boleh terputus (habitBusy di update.ts).
        getBridge().getWebView().evaluateJavascript("!!(window.habitBusy && window.habitBusy())", busy -> {
            if (!"false".equals(busy)) return;
            armed = null; // satu percobaan per kali dibuka
            io.execute(() -> commit(apk(version), false));
        });
    }

    /** Pemilih berkas, kamera, dan sejenisnya dibuka di atas aplikasi ini: aplikasi masih dipakai. */
    private boolean childActivityOpen() {
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        List<ActivityManager.AppTask> tasks = am.getAppTasks();
        for (ActivityManager.AppTask t : tasks) if (t.getTaskInfo().numActivities > 1) return true;
        return false;
    }

    private void commit(File file, boolean byUser) {
        if (!usable(file)) {
            onInstallFailed("Berkas pembaruan rusak. Periksa pembaruan lagi.");
            return;
        }
        Context c = getContext();
        PackageInstaller installer = c.getPackageManager().getPackageInstaller();
        int id = -1;
        try {
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(c.getPackageName());
            params.setSize(file.length());
            if (!byUser && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            }
            id = installer.createSession(params);
            try (PackageInstaller.Session s = installer.openSession(id)) {
                try (InputStream in = new FileInputStream(file); OutputStream out = s.openWrite("base.apk", 0, file.length())) {
                    byte[] buf = new byte[64 * 1024];
                    for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                    s.fsync(out);
                }
                Intent i = new Intent(c, AppUpdateReceiver.class).putExtra(AppUpdateReceiver.EXTRA_BY_USER, byUser);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
                s.commit(PendingIntent.getBroadcast(c, id, i, flags).getIntentSender());
            }
        } catch (Exception e) {
            if (id != -1) try { installer.abandonSession(id); } catch (Exception ignored) { /* sesi sudah tidak ada */ }
            onInstallFailed(e.getMessage());
        }
    }
}
