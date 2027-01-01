package com.driversaathi.mechanic.fullscreen;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Branded incoming-call-style full-screen screen for a new SOS request.
 * Shows only public fields (category + area text). Closes immediately if a
 * sos_cancel broadcast arrives for this request.
 */
public class FullscreenActivity extends Activity {

    private String requestId;
    private boolean receiverRegistered = false;

    private final BroadcastReceiver cancelReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String cancelledId = intent.getStringExtra("requestId");
            if (requestId != null && requestId.equals(cancelledId)) {
                finish();
            }
        }
    };

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        renderIntent(getIntent());
        registerCancelReceiver();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        renderIntent(intent);
    }

    private void registerCancelReceiver() {
        if (receiverRegistered) return;
        IntentFilter filter = new IntentFilter(SosMessagingService.ACTION_CANCEL_SOS);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(cancelReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(cancelReceiver, filter);
        }
        receiverRegistered = true;
    }

    @Override
    protected void onDestroy() {
        if (receiverRegistered) {
            try {
                unregisterReceiver(cancelReceiver);
            } catch (Exception ignored) {
                // Already unregistered
            }
            receiverRegistered = false;
        }
        super.onDestroy();
    }

    private void renderIntent(Intent intent) {
        requestId = intent.getStringExtra("requestId");
        String category = intent.getStringExtra("category");
        String areaText = intent.getStringExtra("areaText");
        if (requestId == null || requestId.isEmpty()) {
            finish();
            return;
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(24), dp(48), dp(24), dp(36));
        root.setBackgroundColor(Color.parseColor("#00285C"));

        // Circular Mechanic Saathi logo badge
        Bitmap logoBm = BadgeIcons.large(this);
        if (logoBm != null) {
            ImageView logo = new ImageView(this);
            logo.setImageBitmap(logoBm);
            logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(96), dp(96));
            lp.bottomMargin = dp(20);
            root.addView(logo, lp);
        }

        TextView kicker = new TextView(this);
        kicker.setText("MECHANIC SAATHI • SOS ALERT");
        kicker.setTextColor(Color.parseColor("#FAC800"));
        kicker.setTextSize(12);
        kicker.setTypeface(null, Typeface.BOLD);
        kicker.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams kickerLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        kickerLp.bottomMargin = dp(10);
        root.addView(kicker, kickerLp);

        TextView title = new TextView(this);
        title.setText("Nayi SOS Request!");
        title.setTextColor(Color.WHITE);
        title.setTextSize(28);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleLp.bottomMargin = dp(24);
        root.addView(title, titleLp);

        // Info card
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(20), dp(20), dp(20), dp(20));
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#0D3B75"));
        cardBg.setCornerRadius(dp(18));
        cardBg.setStroke(dp(1), Color.parseColor("#2A5894"));
        card.setBackground(cardBg);

        TextView cat = new TextView(this);
        cat.setText(SosMessagingService.categoryLabel(category));
        cat.setTextColor(Color.parseColor("#FAC800"));
        cat.setTextSize(22);
        cat.setTypeface(null, Typeface.BOLD);
        cat.setGravity(Gravity.CENTER);
        card.addView(cat, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView area = new TextView(this);
        area.setText(areaText == null || areaText.isEmpty()
            ? "Area nahi diya — request kholkar GPS location dekhein."
            : areaText);
        area.setTextColor(Color.parseColor("#E6EEF8"));
        area.setTextSize(16);
        area.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams areaLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        areaLp.topMargin = dp(10);
        card.addView(area, areaLp);

        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        cardLp.bottomMargin = dp(32);
        root.addView(card, cardLp);

        // Spacer to push buttons toward bottom
        LinearLayout spacer = new LinearLayout(this);
        root.addView(spacer, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        Button accept = new Button(this);
        accept.setText("Accept — Request Kholo");
        accept.setAllCaps(false);
        accept.setTextColor(Color.WHITE);
        accept.setTextSize(17);
        accept.setTypeface(null, Typeface.BOLD);
        GradientDrawable acceptBg = new GradientDrawable();
        acceptBg.setColor(Color.parseColor("#148356"));
        acceptBg.setCornerRadius(dp(14));
        accept.setBackground(acceptBg);
        accept.setPadding(dp(16), dp(14), dp(16), dp(14));
        accept.setOnClickListener(v -> openRequest());
        LinearLayout.LayoutParams acceptLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(56));
        acceptLp.bottomMargin = dp(12);
        root.addView(accept, acceptLp);

        Button decline = new Button(this);
        decline.setText("Abhi nahi (Dismiss)");
        decline.setAllCaps(false);
        decline.setTextColor(Color.parseColor("#E6EEF8"));
        decline.setTextSize(15);
        GradientDrawable declineBg = new GradientDrawable();
        declineBg.setColor(Color.TRANSPARENT);
        declineBg.setStroke(dp(1), Color.parseColor("#5B82B0"));
        declineBg.setCornerRadius(dp(14));
        decline.setBackground(declineBg);
        decline.setOnClickListener(v -> {
            cancelNotification();
            finish();
        });
        LinearLayout.LayoutParams declineLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(50));
        root.addView(decline, declineLp);

        setContentView(root);
    }

    private void openRequest() {
        cancelNotification();
        getSharedPreferences(FullscreenNotifyPlugin.PREFS, MODE_PRIVATE).edit()
            .putString(FullscreenNotifyPlugin.KEY_ACTION_REQUEST, requestId)
            .putString(FullscreenNotifyPlugin.KEY_ACTION, "accept")
            .apply();
        Runnable launchApp = () -> {
            Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (launch != null) {
                launch.putExtra(SosMessagingService.EXTRA_REQUEST_ID, requestId);
                launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                startActivity(launch);
            }
            finish();
        };
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked()) {
                km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                    @Override
                    public void onDismissSucceeded() {
                        launchApp.run();
                    }

                    @Override
                    public void onDismissCancelled() {
                        finish();
                    }

                    @Override
                    public void onDismissError() {
                        launchApp.run();
                    }
                });
                return;
            }
        }
        launchApp.run();
    }

    private void cancelNotification() {
        if (requestId == null) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(FullscreenNotifyPlugin.notificationIdFor(requestId));
        }
    }
}
