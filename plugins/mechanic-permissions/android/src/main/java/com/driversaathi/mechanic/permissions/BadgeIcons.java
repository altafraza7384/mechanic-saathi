package com.driversaathi.mechanic.permissions;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import androidx.core.content.ContextCompat;
import java.io.InputStream;

/**
 * Shared notification icon helpers for Mechanic Saathi.
 *
 * - smallRes(): monochrome white-on-transparent car silhouette (ic_stat_mechanic)
 *   so Android status bars render a crisp icon instead of a solid white blob,
 *   falling back to the launcher icon if the drawable is absent.
 * - brandColor(): navy accent (#00285C) matching the app badge.
 * - large(): full-colour circular Mechanic Saathi badge from public/icon-192.png.
 */
final class BadgeIcons {
    private static final int DEFAULT_BRAND_COLOR = 0xFF00285C;

    private BadgeIcons() {}

    static int smallRes(Context ctx) {
        int id = ctx.getResources().getIdentifier("ic_stat_mechanic", "drawable", ctx.getPackageName());
        return id != 0 ? id : ctx.getApplicationInfo().icon;
    }

    static int brandColor(Context ctx) {
        int id = ctx.getResources().getIdentifier("notification_brand", "color", ctx.getPackageName());
        if (id != 0) {
            try {
                return ContextCompat.getColor(ctx, id);
            } catch (Exception ignored) {
                // fall back to constant
            }
        }
        return DEFAULT_BRAND_COLOR;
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
