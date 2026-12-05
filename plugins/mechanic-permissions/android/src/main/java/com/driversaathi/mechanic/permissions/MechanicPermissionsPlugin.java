package com.driversaathi.mechanic.permissions;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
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
 *
 * Why a custom plugin: Capacitor ships no API for draw-over-other-apps,
 * battery-optimization exemption, or vendor autostart screens. All three are
 * system-settings toggles, so this plugin only CHECKS their state and OPENS
 * the right settings screen — it never flips a toggle silently.
 *
 * The foreground service keeps the app process alive while the mechanic is
 * ONLINE so the Firestore SOS listener keeps running in the background and
 * can raise a local notification for new requests. It does NOT run any JS by
 * itself; the WebView listener does the work. True push (app fully killed)
 * still needs FCM via Cloud Functions (Blaze-gated) — see AGENTS.md.
 */
@CapacitorPlugin(name = "MechanicPermissions")
public class MechanicPermissionsPlugin extends Plugin {

    private static final String ONLINE_CHANNEL_ID = "mechanic_online";
    private static final int ONLINE_NOTIFICATION_ID = 1001;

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

        boolean notifications;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            notifications = nm != null && nm.areNotificationsEnabled();
        } else {
            notifications = true;
        }

        boolean overlay = Settings.canDrawOverlays(ctx);

        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        boolean batteryExempt = pm != null && pm.isIgnoringBatteryOptimizations(pkg);

        // Autostart only exists on some vendors. If no vendor screen resolves,
        // the device does not need it — report unsupported so the UI auto-passes.
        boolean autostartSupported = autostartIntent() != null;

        JSObject ret = new JSObject();
        ret.put("notifications", notifications);
        ret.put("overlay", overlay);
        ret.put("batteryExempt", batteryExempt);
        ret.put("autostartSupported", autostartSupported);
        call.resolve(ret);
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        // The request dialog dead-ends on Vivo/OriginOS: its "Set now" opens
        // the vendor's own battery page instead of granting the exemption,
        // so the row could never turn green. Open the system optimization
        // list directly so the user can set "Don't optimize" for this app.
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            // List activity missing on this ROM — fall back to app details.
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
            // Vendor screen vanished between resolve and launch (OEM ROM
            // drift) — fall back to the app details page, never crash.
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
        Context ctx = getContext().getApplicationContext();
        Intent intent = new Intent(ctx, OnlineService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(intent);
        } else {
            ctx.startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void stopOnlineService(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        ctx.stopService(new Intent(ctx, OnlineService.class));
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
        nm.createNotificationChannel(ch);
    }

    static Notification buildOnlineNotification(Context ctx) {
        createOnlineChannel(ctx);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, ONLINE_CHANNEL_ID)
            .setContentTitle("Mechanic Saathi — Aap ONLINE hain")
            .setContentText("Nayi SOS requests ke liye taiyaar")
            .setOngoing(true);
        // Real badge: single-colour small icon, full-colour large icon.
        androidx.core.graphics.drawable.IconCompat small = BadgeIcons.small();
        if (small != null) {
            b.setSmallIcon(small);
        } else {
            b.setSmallIcon(statIcon(ctx));
        }
        android.graphics.Bitmap large = BadgeIcons.large(ctx);
        if (large != null) b.setLargeIcon(large);
        return b.build();
    }

    /** Brand status-bar icon (wrench and screwdriver); falls back to the app icon. */
    private static int statIcon(Context ctx) {
        int id = ctx.getResources().getIdentifier("ic_stat_mechanic", "drawable", ctx.getPackageName());
        return id != 0 ? id : ctx.getApplicationInfo().icon;
    }

    /** Accent colour for the small icon; 0 means the system default. */
    private static int brandColor(Context ctx) {
        int id = ctx.getResources().getIdentifier("notification_brand", "color", ctx.getPackageName());
        return id != 0 ? androidx.core.content.ContextCompat.getColor(ctx, id) : 0;
    }

    /** Full-colour app logo as the large icon; null if it cannot be drawn. */
    private static android.graphics.Bitmap largeIcon(Context ctx) {
        try {
            android.graphics.drawable.Drawable d = androidx.core.content.ContextCompat.getDrawable(ctx, ctx.getApplicationInfo().icon);
            if (d == null) return null;
            int s = 128;
            android.graphics.Bitmap bm = android.graphics.Bitmap.createBitmap(s, s, android.graphics.Bitmap.Config.ARGB_8888);
            android.graphics.Canvas c = new android.graphics.Canvas(bm);
            d.setBounds(0, 0, s, s);
            d.draw(c);
            return bm;
        } catch (Exception e) {
            return null;
        }
    }

    static int onlineNotificationId() {
        return ONLINE_NOTIFICATION_ID;
    }
}
