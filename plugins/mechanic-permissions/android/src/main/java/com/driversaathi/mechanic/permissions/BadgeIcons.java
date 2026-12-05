package com.driversaathi.mechanic.permissions;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.util.Base64;

import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;

import java.io.InputStream;

/**
 * Notification icons from the real Mechanic Saathi badge.
 *
 * Android draws a notification small icon as one colour (alpha only), so the
 * small icon is a single-colour version of the badge (yellow parts of the logo
 * plus the outer ring, 96px, embedded below so no binary asset is needed).
 * The full-colour badge is the large icon (public/icon-192.png from the web
 * bundle, falling back to the launcher icon).
 */
final class BadgeIcons {
    private BadgeIcons() {}

    private static final String SMALL_PNG =
        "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";

    /** Single-colour badge for the small icon; null if it cannot be decoded. */
    static IconCompat small() {
        try {
            byte[] raw = Base64.decode(SMALL_PNG, Base64.DEFAULT);
            Bitmap bm = BitmapFactory.decodeByteArray(raw, 0, raw.length);
            return bm == null ? null : IconCompat.createWithBitmap(bm);
        } catch (Exception e) {
            return null;
        }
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
