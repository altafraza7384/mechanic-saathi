package com.driversaathi.mechanic.permissions;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;

import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;

import java.io.InputStream;

/**
 * Notification icons from the real Mechanic Saathi badge.
 *
 * The small icon is the full-colour badge shipped as a drawable resource (the
 * vivo/OriginOS skin draws it without tinting). The large icon is the badge (public/icon-192.png from the web
 * bundle, falling back to the launcher icon).
 */
final class BadgeIcons {
    private BadgeIcons() {}

    /**
     * Small icon: the app (launcher) icon, exactly as the notifications did
     * before the brand-icon change. The full-colour badge is the large icon.
     */
    static int smallRes(Context ctx) {
        return ctx.getApplicationInfo().icon;
    }

    /** Full-colour badge for the large icon; null if it cannot be loaded. */
    static Bitmap large(Context ctx) {
        try (InputStream in = ctx.getAssets().open("public/icon-192.png")) {
            Bitmap bm = BitmapFactory.decodeStream(in);
            if (bm != null) return bm;
        } catch (Exception ignored) {
            // fall through to the launcher icon
        }
        try {
            Drawable d = ContextCompat.getDrawable(ctx, ctx.getApplicationInfo().icon);
            if (d == null) return null;
            int s = 128;
            Bitmap bm = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(bm);
            d.setBounds(0, 0, s, s);
            d.draw(c);
            return bm;
        } catch (Exception e) {
            return null;
        }
    }
}
