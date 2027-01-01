package com.driversaathi.mechanic.permissions;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native bridge for the Mechanic Saathi permission onboarding screen and the
 * "online" foreground service.
 */
@CapacitorPlugin(name = "MechanicPermissions")
public class MechanicPermissionsPlugin extends Plugin {

    private static final String ONLINE_CHANNEL_ID = "mechanic_online";
    private static final int ONLINE_NOTIFICATION_ID = 1001;
    private static volatile boolean onlineStarted = false;

    static void markOnlineRunning(boolean running) {
        onlineStarted = running;
    }

    // Vendor autostart screens. Order matters only for the fallback chain;
    // resolveActivity() decides which (if any) actually exists on the device.
    private static final String[][] AUTOSTART_INTENTS = {
        // Xiaomi / Redmi / Poco
        {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
        // Oppo / Realme (ColorOS)
        {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
        {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
        {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
        // Vivo / iQOO
        {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
        // Huawei / Honor
        {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
        {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
        // OnePlus
        {"com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
        // Asus
        {"com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"},
    };

    private Intent autostartIntent() {
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        for (String[] comp : AUTOSTART_INTENTS) {
            Intent intent = new Intent();
            intent.setComponent(new ComponentName(comp[0], comp[1]));
            if (intent.resolveActivity(pm) != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                return intent;
            }
        }
        return null;
    }

    private Intent appDetailsIntent() {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.parse("package:" + getContext().getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return intent;
    }

    @PluginMethod
    public void checkStatus(PluginCall call) {
        Context ctx = getContext();
        String pkg = ctx.getPackageName();

        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        boolean notifications;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            notifications = nm != null && nm.areNotificationsEnabled();
        } else {
            notifications = true;
        }

        boolean fullScreenIntent = true;
        if (Build.VERSION.SDK_INT >= 34 && nm != null) {
            fullScreenIntent = nm.canUseFullScreenIntent();
        }

        boolean overlay = Settings.canDrawOverlays(ctx);

        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        boolean batteryExempt = pm != null && pm.isIgnoringBatteryOptimizations(pkg);

        boolean autostartSupported = autostartIntent() != null;

        JSObject ret = new JSObject();
        ret.put("notifications", notifications);
        ret.put("overlay", overlay);
        ret.put("batteryExempt", batteryExempt);
        ret.put("autostartSupported", autostartSupported);
        ret.put("fullScreenIntent", fullScreenIntent);
        call.resolve(ret);
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            try {
                getContext().startActivity(appDetailsIntent());
            } catch (Exception ignored) {
                call.reject("Could not open overlay settings");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        Intent intent;
        if (Build.VERSION.SDK_INT >= 34) {
            intent = new Intent(
                Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        } else {
            intent = appDetailsIntent();
        }
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            try {
                getContext().startActivity(appDetailsIntent());
            } catch (Exception ignored) {
                call.reject("Could not open full-screen alert settings");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            try {
                getContext().startActivity(appDetailsIntent());
            } catch (Exception ignored) {
                call.reject("Could not open battery settings");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void openAutostartSettings(PluginCall call) {
        Intent intent = autostartIntent();
        boolean fallback = false;
        if (intent == null) {
            intent = appDetailsIntent();
            fallback = true;
        }
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            try {
                getContext().startActivity(appDetailsIntent());
                fallback = true;
            } catch (Exception ignored) {
                call.reject("Could not open autostart settings");
                return;
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        ret.put("fallback", fallback);
        call.resolve(ret);
    }

    @PluginMethod
    public void startOnlineService(PluginCall call) {
        if (onlineStarted) {
            call.resolve();
            return;
        }
        Context ctx = getContext().getApplicationContext();
        Intent intent = new Intent(ctx, OnlineService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(intent);
            } else {
                ctx.startService(intent);
            }
            onlineStarted = true;
            call.resolve();
        } catch (RuntimeException e) {
            onlineStarted = false;
            call.reject("Could not start online service: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopOnlineService(PluginCall call) {
        onlineStarted = false;
        Context ctx = getContext().getApplicationContext();
        try {
            ctx.stopService(new Intent(ctx, OnlineService.class));
        } catch (RuntimeException ignored) {
            // Best-effort stop.
        }
        call.resolve();
    }

    /** Creates the persistent "you are online" notification channel. */
    static void createOnlineChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(ONLINE_CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(
            ONLINE_CHANNEL_ID,
            "Online status",
            NotificationManager.IMPORTANCE_LOW
        );
        ch.setDescription("Shows while you are ONLINE so SOS requests keep arriving in the background.");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    static Notification buildOnlineNotification(Context ctx) {
        createOnlineChannel(ctx);
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent contentPi = null;
        if (launch != null) {
            launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            contentPi = PendingIntent.getActivity(
                ctx,
                ONLINE_NOTIFICATION_ID,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
        }
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, ONLINE_CHANNEL_ID)
            .setContentTitle("Mechanic Saathi — Aap ONLINE hain")
            .setContentText("Nayi SOS requests ke liye taiyaar")
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setSmallIcon(BadgeIcons.smallRes(ctx))
            .setColor(BadgeIcons.brandColor(ctx));
        if (contentPi != null) {
            b.setContentIntent(contentPi);
        }
        Bitmap large = BadgeIcons.large(ctx);
        if (large != null) {
            b.setLargeIcon(large);
        }
        return b.build();
    }

    static int onlineNotificationId() {
        return ONLINE_NOTIFICATION_ID;
    }
}
