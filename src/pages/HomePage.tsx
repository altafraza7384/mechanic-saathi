import { useEffect, useMemo, useRef, useState } from "react";
import { collection, onSnapshot, query, where, doc, updateDoc } from "firebase/firestore";
import { Link, useNavigate } from "react-router-dom";
import { db } from "../lib/firebase";
import { useAuth } from "../lib/auth";
import { categoryLabel, servesCategory, type SosRequest } from "../lib/types";
import { distanceKm } from "../lib/geohash";
import {
  cancelRequestNotification,
  ensureSosChannel,
  getPermissionRows,
  isNative,
  notifyNewRequest,
  startOnlineService,
  stopOnlineService,
} from "../lib/permissions";
import { cancelFullscreenNotification, registerFcmToken } from "../lib/fullscreenNotify";
import { t } from "../lib/i18n";

function initials(name: string) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "MS";
  return parts.map((x) => x[0]).join("").slice(0, 2).toUpperCase();
}

function serviceIcon(category: string) {
  if (category === "battery") return "🔋";
  if (category === "towing") return "🚛";
  if (category === "other" || category === "custom") return "🔧";
  return "🚗";
}

export default function HomePage() {
  const { user, profile, refreshProfile, patchProfile } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<SosRequest[]>([]);
  const [hasLoadedRequests, setHasLoadedRequests] = useState(false);
  const [loadError, setLoadError] = useState<"none" | "permission" | "network">("none");
  const [holdNotice, setHoldNotice] = useState(false);
  const [permBanner, setPermBanner] = useState(false);
  const [toggling, setToggling] = useState(false);

  const forcedOfflineRef = useRef(false);
  const seenRef = useRef<Set<string>>(new Set());
  const notifiedRef = useRef<Set<string>>(new Set());
  const firstOnlineSnapshotRef = useRef(false);

  const isHeld = profile?.status === "held";
  const warningCount = profile?.warnings ?? 0;
  const uid = user?.uid ?? null;
  const isOnline = Boolean(profile?.isOnline);
  const status = profile?.status;

  // Listen to pending SOS requests.
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, "sos_requests"), where("status", "==", "pending"));
    return onSnapshot(
      q,
      (snap) => {
        setLoadError("none");
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SosRequest);
        rows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        setRequests(rows);
        setHasLoadedRequests(true);
      },
      (err) => {
        setHasLoadedRequests(true);
        if (err.code === "permission-denied") {
          setLoadError("permission");
        } else {
          setLoadError("network");
        }
      },
    );
  }, [uid]);

  const visible = useMemo(() => {
    if (!profile) return [];
    return requests.filter((r) => {
      if (!servesCategory(profile.categories, r.category)) return false;
      if (
        profile.lat !== null &&
        profile.lng !== null &&
        r.approxLat !== null &&
        r.approxLng !== null &&
        distanceKm(profile.lat, profile.lng, r.approxLat, r.approxLng) >
          profile.serviceRadiusKm
      ) {
        return false;
      }
      return true;
    });
  }, [requests, profile]);

  // Start/stop foreground service & FCM token registration using uid (not user
  // object identity) so ID-token refreshes do not restart the service.
  useEffect(() => {
    if (!profile) return;
    if (isOnline && status !== "held") {
      void (async () => {
        await ensureSosChannel();
        await startOnlineService();
        if (uid) void registerFcmToken(uid);
      })();
    } else {
      void stopOnlineService();
    }
  }, [uid, isOnline, status]);

  // Trigger local fallback alerts only for genuinely new requests after the
  // initial Firestore snapshot lands, and reset cleanly when going offline.
  useEffect(() => {
    if (!isOnline || status === "held") {
      notifiedRef.current.forEach((id) => {
        void cancelRequestNotification(id);
        void cancelFullscreenNotification(id);
      });
      notifiedRef.current.clear();
      firstOnlineSnapshotRef.current = false;
      return;
    }
    if (!hasLoadedRequests) return;
    if (!firstOnlineSnapshotRef.current) {
      seenRef.current.clear();
      visible.forEach((r) => seenRef.current.add(r.id));
      firstOnlineSnapshotRef.current = true;
      return;
    }
    visible.forEach((r) => {
      if (!seenRef.current.has(r.id)) {
        seenRef.current.add(r.id);
        notifiedRef.current.add(r.id);
        void notifyNewRequest(r);
      }
    });
    notifiedRef.current.forEach((id) => {
      if (!visible.some((r) => r.id === id)) {
        notifiedRef.current.delete(id);
        void cancelRequestNotification(id);
        void cancelFullscreenNotification(id);
      }
    });
  }, [visible, hasLoadedRequests, isOnline, status]);

  // Re-check missing permissions on focus and visibility return from Android Settings.
  useEffect(() => {
    if (!isNative) return;
    const check = () => {
      getPermissionRows()
        .then((rows) => setPermBanner(rows.some((r) => r.state === "missing")))
        .catch(() => {});
    };
    const onVis = () => {
      if (document.visibilityState === "visible") check();
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Force held mechanic offline if still marked online.
  useEffect(() => {
    if (status !== "held") {
      forcedOfflineRef.current = false;
      return;
    }
    if (!uid || !isOnline || forcedOfflineRef.current) return;
    forcedOfflineRef.current = true;
    updateDoc(doc(db, "mechanics", uid), { isOnline: false })
      .then(refreshProfile)
      .catch(() => {
        forcedOfflineRef.current = false;
      });
  }, [uid, isOnline, status, refreshProfile]);

  const toggleOnline = async () => {
    if (!uid || !profile || toggling) return;
    if (isHeld) {
      setHoldNotice(true);
      return;
    }
    const next = !profile.isOnline;
    setToggling(true);
    setHoldNotice(false);
    patchProfile({ isOnline: next });
    try {
      await updateDoc(doc(db, "mechanics", uid), { isOnline: next });
    } catch {
      patchProfile({ isOnline: !next });
    } finally {
      setToggling(false);
      void refreshProfile();
    }
  };

  if (!profile) {
    return (
      <div className="page">
        <div className="header-brand">
          <img src="/icon-192.png" alt="Mechanic Saathi" className="header-logo" />
          <div className="brand-kicker">{t("ui.brand")}</div>
        </div>
        <h1>{t("ui.garageReady")}</h1>
        <p className="muted">{t("ui.setupDesc")}</p>
        <button onClick={() => navigate("/profile")}>{t("ui.profileSetup")}</button>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="between">
        <div className="header-brand">
          <img src="/icon-192.png" alt="Mechanic Saathi" className="header-logo" />
          <div>
            <div className="brand-kicker" style={{ fontSize: 11 }}>
              {t("ui.brand")}
            </div>
            <p className="muted">{t("ui.namaste", { n: profile.name || "Mechanic" })}</p>
          </div>
        </div>
        <div className="profile-initial">{initials(profile.name)}</div>
      </div>

      <div className="hero">
        <button
          type="button"
          role="switch"
          aria-checked={profile.isOnline && !isHeld}
          disabled={toggling}
          className={`availability ${isHeld ? "is-held" : profile.isOnline ? "is-online" : ""}`}
          onClick={toggleOnline}
        >
          <span>
            ●{" "}
            {isHeld
              ? t("ui.accountHold")
              : profile.isOnline
                ? t("ui.online")
                : t("ui.offline")}
          </span>
          <span className={`toggle ${profile.isOnline && !isHeld ? "" : "off"}`}>
            <i />
          </span>
        </button>
        <h2>
          {isHeld
            ? t("ui.holdReview")
            : profile.isOnline
              ? t("ui.onlineReady")
              : t("ui.offlineReady")}
        </h2>
        <p>
          {isHeld
            ? t("ui.holdDesc")
            : profile.isOnline
              ? t("ui.onlineDesc")
              : t("ui.offlineDesc")}
        </p>
        <div className="hero-meta">
          <span>📍 {t("ui.area", { n: profile.serviceRadiusKm })}</span>
          <span>🕒 {profile.workingHours || t("ui.hoursUnset")}</span>
        </div>
      </div>

      {!profile.phoneVerified && !isHeld && (
        <div className="notice info">
          <span className="notice-icon" aria-hidden="true">⏳</span>
          <div>
            <strong>{t("home.verifyPendingTitle")}</strong>
            <p>{t("home.verifyPendingDesc")}</p>
          </div>
        </div>
      )}

      {permBanner && !isHeld && (
        <div className="notice">
          <span className="notice-icon" aria-hidden="true">🔔</span>
          <div>
            <strong>{t("ui.alertSetup")}</strong>
            <br />
            <button
              type="button"
              className="text-link"
              onClick={() => navigate("/permissions")}
            >
              {t("ui.setupNow")}
            </button>
          </div>
        </div>
      )}

      {isHeld && (
        <div className="notice">
          <span className="notice-icon" aria-hidden="true">⚠</span>
          <div>
            <strong>{t("ui.holdBanner")}</strong>
            <p>
              {profile.held_reason || t("ui.adminReview")} ·{" "}
              {t("ui.warnings", { n: warningCount })}
            </p>
          </div>
        </div>
      )}

      {holdNotice && <p className="error">{t("ui.holdNotice")}</p>}

      <div className="section-head">
        <h2>
          {t("ui.newRequests")}{" "}
          <span style={{ color: "var(--orange)" }}>{visible.length || ""}</span>
        </h2>
        <span>{t("ui.nearby")}</span>
      </div>

      {loadError === "permission" && profile.phoneVerified && (
        <p className="error">{t("ui.loadRequests")}</p>
      )}
      {loadError === "network" && <p className="error">{t("ui.loadRequests")}</p>}

      {!profile.isOnline ? (
        <div className="card pad">
          <p className="muted">{t("ui.onlineEmpty")}</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="card pad">
          <p className="muted">
            {loadError === "permission" && !profile.phoneVerified
              ? t("home.verifyPendingDesc")
              : t("ui.noPending")}
          </p>
        </div>
      ) : (
        <div className="stack">
          {visible.map((r) => (
            <Link key={r.id} to={`/request/${r.id}`} className="card request-card">
              <div className="request-card-head">
                <span className="service-icon" aria-hidden="true">
                  {serviceIcon(r.category)}
                </span>
                <div>
                  <strong>{categoryLabel(r.category)}</strong>
                  <p className="muted">
                    {t("ui.justArrived", { n: r.id.slice(0, 6).toUpperCase() })}
                  </p>
                </div>
                <span className="badge">{t("ui.new")}</span>
              </div>
              <div className="request-location">
                <span aria-hidden="true">📍</span>
                <span>{r.areaText || t("areaGps")}</span>
              </div>
              <p className="request-meta">
                {profile.lat != null && profile.lng != null && r.approxLat != null && r.approxLng != null
                  ? t("ui.kmAway", {
                      n: distanceKm(
                        profile.lat,
                        profile.lng,
                        r.approxLat,
                        r.approxLng,
                      ).toFixed(1),
                    })
                  : ""}
              </p>
              {r.description && <p className="request-copy">“{r.description}”</p>}
              <span className="primary-card-btn">{t("ui.requestView")}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
