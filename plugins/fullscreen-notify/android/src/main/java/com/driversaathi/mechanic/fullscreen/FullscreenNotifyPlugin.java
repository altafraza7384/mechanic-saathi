package com.driversaathi.mechanic.fullscreen;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.messaging.FirebaseMessaging;

/**
 * Native bridge for the full-screen SOS notification.
 * Methods: getToken, cancelNotification, getLaunchAction.
 * Also intercepts new launch intents containing EXTRA_REQUEST_ID so tapping
 * an FCM notification body opens the exact request page even on cold start.
 */
@CapacitorPlugin(name = "FullscreenNotify")
public class FullscreenNotifyPlugin extends Plugin {

    static final String PREFS = "sos_fullscreen_prefs";
    static final String KEY_ACTION_REQUEST = "launch_request_id";
    static final String KEY_ACTION = "launch_action";
    static final String KEY_TOKEN = "fcm_token";

    static int notificationIdFor(String requestId) {
        int h = 0;
        for (int i = 0; i < requestId.length(); i++) {
            h = 31 * h + requestId.charAt(i);
        }
        return ((h & 0x7fffffff) % 1000000000) + 1;
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        captureIntentRequest(intent);
    }

    private void captureIntentRequest(Intent intent) {
        if (intent == null) return;
        String requestId = intent.getStringExtra(SosMessagingService.EXTRA_REQUEST_ID);
        if (requestId == null || requestId.isEmpty()) return;
        intent.removeExtra(SosMessagingService.EXTRA_REQUEST_ID);
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_ACTION_REQUEST, requestId)
            .putString(KEY_ACTION, "open")
            .apply();
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (!task.isSuccessful() || task.getResult() == null) {
                String stored = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TOKEN, null);
                if (stored != null) {
                    JSObject ret = new JSObject();
                    ret.put("token", stored);
                    call.resolve(ret);
                } else {
                    call.reject("No FCM token available");
                }
                return;
            }
            String token = task.getResult();
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TOKEN, token).apply();
            JSObject ret = new JSObject();
            ret.put("token", token);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void cancelNotification(PluginCall call) {
        String requestId = call.getString("requestId");
        if (requestId == null) {
            call.reject("requestId is required");
            return;
        }
        NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(notificationIdFor(requestId));
        }
        // Also close FullscreenActivity if it is showing for this request.
        Intent cancel = new Intent(SosMessagingService.ACTION_CANCEL_SOS);
        cancel.setPackage(getContext().getPackageName());
        cancel.putExtra("requestId", requestId);
        getContext().sendBroadcast(cancel);
        call.resolve();
    }

    @PluginMethod
    public void getLaunchAction(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            captureIntentRequest(activity.getIntent());
        }
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String requestId = prefs.getString(KEY_ACTION_REQUEST, null);
        String action = prefs.getString(KEY_ACTION, null);
        // Read-once: clear immediately so a later read cannot re-fire it.
        prefs.edit().remove(KEY_ACTION_REQUEST).remove(KEY_ACTION).apply();
        JSObject ret = new JSObject();
        ret.put("requestId", requestId == null ? JSObject.NULL : requestId);
        ret.put("action", action == null ? JSObject.NULL : action);
        call.resolve(ret);
    }
}
