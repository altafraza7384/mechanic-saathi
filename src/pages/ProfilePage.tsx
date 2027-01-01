import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { doc, setDoc } from "firebase/firestore";
import { useNavigate } from "react-router-dom";
import { db } from "../lib/firebase";
import { useAuth } from "../lib/auth";
import { CATEGORIES, normalizeCategory, type CarSosCategory } from "../lib/types";
import { encodeGeohash } from "../lib/geohash";
import { permissionsDone } from "../lib/permissions";
import { getLanguage, setLanguage, t, LANGUAGES, type Language } from "../lib/i18n";

async function getShopLocation(): Promise<{ lat: number; lng: number }> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await Geolocation.checkPermissions();
      if (perm.location !== "granted" && perm.coarseLocation !== "granted") {
        const req = await Geolocation.requestPermissions();
        if (req.location !== "granted" && req.coarseLocation !== "granted") {
          throw new Error("location-denied");
        }
      }
      try {
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 5000,
          maximumAge: 60000,
        });
        return { lat: pos.coords.latitude, lng: pos.coords.longitude };
      } catch {
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: false,
          timeout: 8000,
          maximumAge: 600000,
        });
        return { lat: pos.coords.latitude, lng: pos.coords.longitude };
      }
    } catch (e) {
      throw e instanceof Error ? e : new Error("location-failed");
    }
  }
  return new Promise<{ lat: number; lng: number }>((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("no-geolocation"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () =>
        navigator.geolocation.getCurrentPosition(
          (q) => resolve({ lat: q.coords.latitude, lng: q.coords.longitude }),
          reject,
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 600000 },
        ),
      { enableHighAccuracy: true, timeout: 4000, maximumAge: 60000 },
    );
  });
}

function phoneNumber(input: string): string | null {
  const d = input.replace(/\D/g, "");
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith("91")) return `+${d}`;
  return null;
}

export default function ProfilePage() {
  const { user, profile, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(profile?.name || "");
  const [shop, setShop] = useState(profile?.shopName || "");
  const [cats, setCats] = useState<CarSosCategory[]>(() =>
    (profile?.categories || [])
      .map(normalizeCategory)
      .filter((x): x is CarSosCategory => x !== null),
  );
  const [custom, setCustom] = useState((profile?.customServices || []).join(", "));
  const [charges, setCharges] = useState(profile?.charges || "");
  const [hours, setHours] = useState(profile?.workingHours || "");
  const [radius, setRadius] = useState(profile?.serviceRadiusKm || 10);
  const [phone, setPhone] = useState(profile?.phone?.replace(/^\+91/, "") || "");
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lang, setLang] = useState<Language>(getLanguage());

  const hydratedFor = useRef<string | null>(profile?.id ?? null);
  useEffect(() => {
    if (!profile?.id || hydratedFor.current === profile.id) return;
    hydratedFor.current = profile.id;
    setName(profile.name || "");
    setShop(profile.shopName || "");
    setCats(
      (profile.categories || [])
        .map(normalizeCategory)
        .filter((x): x is CarSosCategory => x !== null),
    );
    setCustom((profile.customServices || []).join(", "));
    setCharges(profile.charges || "");
    setHours(profile.workingHours || "");
    setRadius(profile.serviceRadiusKm || 10);
    setPhone(profile.phone?.replace(/^\+91/, "") || "");
  }, [profile]);

  const shown =
    loc ??
    (profile?.lat != null && profile?.lng != null
      ? { lat: profile.lat, lng: profile.lng }
      : null);

  const toggle = (c: CarSosCategory) =>
    setCats((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));

  const chooseLang = (l: Language) => {
    setLanguage(l);
    setLang(l);
  };

  const pickLocation = async () => {
    setError("");
    setLocating(true);
    try {
      setLoc(await getShopLocation());
    } catch {
      setError(t("profile.errLocation"));
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    setError("");
    if (!name.trim() || !shop.trim()) {
      setError(t("profile.errForm"));
      return;
    }
    const full = phoneNumber(phone);
    if (!full) {
      setError(t("profile.errPhone"));
      return;
    }
    if (!cats.length) {
      setError(t("profile.errCats"));
      return;
    }
    if (!user) {
      setError(t("profile.errLogin"));
      return;
    }
    setBusy(true);
    try {
      let final = loc;
      if (!final && profile?.lat != null && profile.lng != null) {
        final = { lat: profile.lat, lng: profile.lng };
      }
      if (!final) {
        try {
          final = await getShopLocation();
        } catch {
          setError(t("profile.errLocation"));
          return;
        }
      }
      // Never send `uid` on update: shared Firestore rules reject updates
      // that affect `uid` or admin-managed fields.
      const payload: Record<string, unknown> = {
        name: name.trim(),
        shopName: shop.trim(),
        phone: full,
        categories: cats,
        customServices: custom
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        charges: charges.trim() || null,
        workingHours: hours.trim() || null,
        lat: final.lat,
        lng: final.lng,
        geohash: encodeGeohash(final.lat, final.lng, 7),
        serviceRadiusKm: radius,
        updated_at: new Date().toISOString(),
      };
      if (!profile) {
        payload.uid = user.uid;
        payload.isOnline = false;
      }
      await setDoc(doc(db, "mechanics", user.uid), payload, { merge: true });
      await refreshProfile();
      navigate(permissionsDone() ? "/" : "/permissions");
    } catch {
      setError(t("profile.errSave"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="topbar">
        {profile && (
          <button
            type="button"
            className="ghost back"
            onClick={() => navigate("/")}
            aria-label={t("backPlain")}
          >
            ‹
          </button>
        )}
        <div className="topbar-copy">
          <h1>{t("ui.profile")}</h1>
          <p>{t("ui.profileSubtitle")}</p>
        </div>
      </div>

      <div className="card profile-card">
        <span className="profile-initial">
          {(shop || name || "MS").trim().slice(0, 2).toUpperCase()}
        </span>
        <div style={{ minWidth: 0 }}>
          <strong>{shop || t("ui.shop")}</strong>
          <p className="muted">{t("ui.profileDetails")}</p>
        </div>
        <span className={`badge ${profile?.phoneVerified ? "success" : "warn"}`}>
          {profile?.phoneVerified ? t("ui.verified") : t("ui.verifyPending")}
        </span>
      </div>

      {profile?.phoneVerified ? (
        <div className="notice success">
          <span className="notice-icon" aria-hidden="true">✓</span>
          <p>{t("profile.verified", { n: profile.phone })}</p>
        </div>
      ) : (
        <div className="notice info">
          <span className="notice-icon" aria-hidden="true">⏳</span>
          <p>{profile ? t("profile.pending") : t("profile.pendingHint")}</p>
        </div>
      )}

      <div className="form-section">
        <h2>{t("ui.info")}</h2>
        <label>{t("ui.name")}</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Rajesh Sharma"
          autoComplete="name"
        />
        <label>{t("ui.shop")}</label>
        <input
          value={shop}
          onChange={(e) => setShop(e.target.value)}
          placeholder="e.g. Sharma Auto Garage"
        />
        <label>{t("ui.mobile")}</label>
        <input
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={t("profile.phonePlaceholder")}
          autoComplete="tel-national"
        />
      </div>

      <div className="form-section">
        <div className="between">
          <h2>{t("ui.services")}</h2>
          <span className="muted">{t("ui.multiple")}</span>
        </div>
        <div className="chips">
          {CATEGORIES.filter((c) => c.id !== "custom").map((c) => (
            <button
              type="button"
              key={c.id}
              className={cats.includes(c.id) ? "chip on" : "chip"}
              onClick={() => toggle(c.id)}
            >
              <span>{c.label}</span>
              <span>{cats.includes(c.id) ? "✓" : ""}</span>
            </button>
          ))}
          <button
            type="button"
            className={cats.includes("custom") ? "chip on" : "chip"}
            onClick={() => toggle("custom")}
          >
            <span>{t("ui.other")}</span>
            <span>{cats.includes("custom") ? "✓" : ""}</span>
          </button>
        </div>
        <label>{t("ui.customServices")}</label>
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          placeholder="e.g. AC repair, Jump start"
        />
        <label>{t("ui.visiting")}</label>
        <input
          value={charges}
          onChange={(e) => setCharges(e.target.value)}
          placeholder="e.g. ₹200"
        />
      </div>

      <div className="form-section">
        <h2>{t("ui.areaSection")}</h2>
        <label>{t("ui.hours")}</label>
        <input
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          placeholder="e.g. 9 AM – 9 PM"
        />
        <label>{t("ui.radius", { n: radius })}</label>
        <input
          type="range"
          min="5"
          max="30"
          step="5"
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
        />
        <button className="ghost" type="button" onClick={pickLocation} disabled={locating}>
          {locating
            ? t("profile.locating")
            : shown
              ? loc
                ? t("ui.locationSet", {
                    lat: shown.lat.toFixed(3),
                    lng: shown.lng.toFixed(3),
                  })
                : `${t("ui.locationSaved", {
                    lat: shown.lat.toFixed(3),
                    lng: shown.lng.toFixed(3),
                  })} · ${t("ui.updateLocation")}`
              : t("ui.setLocation")}
        </button>
      </div>

      <div className="form-section">
        <h2>{t("ui.language")}</h2>
        <div className="chips">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              className={lang === l.code ? "chip on" : "chip"}
              onClick={() => chooseLang(l.code)}
            >
              <span>{l.label}</span>
              <span>{lang === l.code ? "✓" : ""}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <button className="danger-ghost small" type="button" onClick={() => void logout()}>
        {t("home.logout")}
      </button>

      <div className={`sticky-cta ${!profile ? "no-nav" : ""}`}>
        <button type="button" onClick={save} disabled={busy}>
          {busy ? t("ui.save") : t("ui.saveProfile")}
        </button>
      </div>
    </div>
  );
}
