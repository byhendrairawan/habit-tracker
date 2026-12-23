package id.habittracker.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

/** Menerima hasil pemasangan dari sistem. Bila berhasil, proses ini sudah diganti versi baru. */
public class AppUpdateReceiver extends BroadcastReceiver {

    static final String EXTRA_BY_USER = "byUser";

    @Override
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        boolean byUser = intent.getBooleanExtra(EXTRA_BY_USER, false);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (byUser && confirm != null) {
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            }
            // Sistem tetap meminta konfirmasi: jangan ganggu dari latar belakang, tunggu tombol Pasang.
            int id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1);
            try {
                context.getPackageManager().getPackageInstaller().abandonSession(id);
            } catch (Exception ignored) {
                // sesi sudah tidak ada
            }
            return;
        }
        if (status != PackageInstaller.STATUS_SUCCESS) {
            AppUpdatePlugin.onInstallFailed(status == PackageInstaller.STATUS_FAILURE_ABORTED ? "Pemasangan dibatalkan" : intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        }
    }
}
