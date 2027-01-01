package com.driversaathi.mechanic.permissions;

import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Minimal foreground service showing the persistent "you are ONLINE"
 * notification so Android keeps the app process alive while the mechanic is
 * ONLINE.
 *
 * Guarded against duplicate startForeground() calls so the notification does
 * not repeatedly re-post / jump back to "Now". Also handles Android 15/16
 * dataSync timeout cleanly instead of crashing.
 */
public class OnlineService extends Service {

    private boolean foregrounded = false;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!foregrounded) {
            try {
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
                foregrounded = true;
                MechanicPermissionsPlugin.markOnlineRunning(true);
            } catch (RuntimeException e) {
                // Android 12+/14+ may deny foreground starts from the background
                // or without notification/FGS permission. Stop cleanly instead of crashing.
                foregrounded = false;
                MechanicPermissionsPlugin.markOnlineRunning(false);
                stopSelf(startId);
                return START_NOT_STICKY;
            }
        }
        return START_STICKY;
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        // Required on Android 15+ for dataSync services so the system does not
        // crash the app after the 6-hour foreground service runtime limit.
        foregrounded = false;
        MechanicPermissionsPlugin.markOnlineRunning(false);
        stopSelf(startId);
    }

    @Override
    public void onDestroy() {
        foregrounded = false;
        MechanicPermissionsPlugin.markOnlineRunning(false);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
