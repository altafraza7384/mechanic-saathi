package com.driversaathi.mechanic.permissions;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Minimal foreground service. It shows the persistent "you are ONLINE"
 * notification and, by being a foreground service, keeps the app process
 * alive so the WebView's Firestore SOS listener keeps running while the
 * mechanic is ONLINE — even when the app is in the background.
 *
 * It runs no logic of its own: starting/stopping is driven from JS when the
 * mechanic toggles ONLINE/OFFLINE, and the service is stopped on OFFLINE.
 * If Android kills the process anyway (or the phone reboots), the listener
 * is gone until the mechanic reopens the app — only FCM push (Blaze-gated)
 * can wake a fully-killed app, and that is a separate, later step.
 */
public class OnlineService extends Service {

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                MechanicPermissionsPlugin.onlineNotificationId(),
                MechanicPermissionsPlugin.buildOnlineNotification(this),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(
                MechanicPermissionsPlugin.onlineNotificationId(),
                MechanicPermissionsPlugin.buildOnlineNotification(this)
            );
        }
        postDiagnostics();
        // If killed, restart the service (the JS listener resumes when the
        // WebView process is restored; it does not restart by itself).
        return START_STICKY;
    }

    // DIAGNOSTIC ONLY (never merged): 4 plain local notifications, none from a
    // foreground service, to find which property makes vivo show its own icon.
    private void postDiagnostics() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel low = new NotificationChannel("diag_low", "Diag LOW", NotificationManager.IMPORTANCE_LOW);
            NotificationChannel def = new NotificationChannel("diag_default", "Diag DEFAULT silent", NotificationManager.IMPORTANCE_DEFAULT);
            def.setSound(null, null);
            def.enableVibration(false);
            nm.createNotificationChannel(low);
            nm.createNotificationChannel(def);
        }
        int app = getApplicationInfo().icon;
        int sil = getResources().getIdentifier("ic_diag_silhouette", "drawable", getPackageName());
        nm.notify(9001, diag("diag_low", "A LOW, not ongoing, app icon", app, false));
        nm.notify(9002, diag("diag_default", "B DEFAULT silent, not ongoing, app icon", app, false));
        nm.notify(9003, diag("diag_default", "C DEFAULT silent, ongoing, app icon", app, true));
        nm.notify(9004, diag("diag_default", "D DEFAULT silent, not ongoing, white silhouette", sil != 0 ? sil : app, false));
    }

    private Notification diag(String channel, String title, int icon, boolean ongoing) {
        return new androidx.core.app.NotificationCompat.Builder(this, channel)
            .setContentTitle(title)
            .setContentText("Diagnostic test")
            .setSmallIcon(icon)
            .setOngoing(ongoing)
            .build();
    }

    @Override
    public void onDestroy() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            for (int id = 9001; id <= 9004; id++) nm.cancel(id);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
