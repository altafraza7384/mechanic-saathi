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
     * Small icon: the full-colour badge as a real drawable resource
     * (res/drawable-nodpi/ic_stat_badge_color.png). Falls back to the old
     * wrench icon, then the app icon.
     */
    static int smallRes(Context ctx) {
        String pkg = ctx.getPackageName();
        int id = ctx.getResources().getIdentifier("ic_stat_badge_color", "drawable", pkg);
        if (id == 0) id = ctx.getResources().getIdentifier("ic_stat_mechanic", "drawable", pkg);
        return id != 0 ? id : ctx.getApplicationInfo().icon;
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
