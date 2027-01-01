import { useEffect, useState } from "react";
import { doc, onSnapshot, runTransaction, updateDoc } from "firebase/firestore";
import { useNavigate, useParams } from "react-router-dom";
import { db } from "../lib/firebase";
import { distanceKm } from "../lib/geohash";
import { useAuth } from "../lib/auth";
import { categoryLabel, type SosRequest, type SosRequestDetails } from "../lib/types";
import { cancelRequestNotification } from "../lib/permissions";
import { cancelFullscreenNotification } from "../lib/fullscreenNotify";
import { t, statusLabel } from "../lib/i18n";

function serviceIcon(c: string) {
  if (c === "battery") return "🔋";
  if (c === "towing") return "🚛";
  if (c === "other" || c === "custom") return "🔧";
  return "🚗";
}

export default function RequestPage() {
  const { id } = useParams();
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [req, setReq] = useState<SosRequest | null>(null);
  const [details, setDetails] = useState<SosRequestDetails | null>(null);
  const [detailsError, setDetailsError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  // Clear the notification for this request once opened.
  useEffect(() => {
    if (!id) return;
    void cancelRequestNotification(id);
    void cancelFullscreenNotification(id);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      doc(db, "sos_requests", id),
      (s) => {
        if (!s.exists()) {
          setNotFound(true);
          return;
        }
        setReq({ id: s.id, ...s.data() } as SosRequest);
      },
      () => setError(t("req.errLoad")),
    );
  }, [id]);

  useEffect(() => {
    if (!req || req.mechanicId !== user?.uid || !id) return;
    setDetailsError(false);
    return onSnapshot(
      doc(db, "sos_request_details", id),
      (s) => {
        if (s.exists()) {
          setDetailsError(false);
          setDetails({ id: s.id, ...s.data() } as SosRequestDetails);
        }
      },
      () => setDetailsError(true),
    );
  }, [req, user, id, retry]);

  const claimDetails = async () => {
    if (!id || !user) return;
    setDetailsError(false);
    let lastErr: unknown = null;
    for (let i = 0; i < 3; i++) {
      try {
        await updateDoc(doc(db, "sos_request_details", id), {
          mechanicId: user.uid,
        });
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
      }
    }
    if (lastErr) {
      setDetailsError(true);
      throw lastErr;
    }
    setRetry((x) => x + 1);
  };

  const accept = async () => {
    if (!req || !user || !id) return;
    if (!profile) {
      setError(t("req.errProfile"));
      return;
    }
    if (profile.status === "held") {
      setError(t("req.errHold"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, "sos_requests", id);
        const s = await tx.get(ref);
        if (!s.exists()) throw new Error(t("req.errNotFound"));
        if (s.data().status !== "pending") throw new Error(t("req.errTaken"));
        tx.update(ref, {
          status: "accepted",
          mechanicId: user.uid,
          mechanicName: profile.name,
          mechanicPhone: profile.phone || user.phoneNumber || "",
        });
      });
      void cancelRequestNotification(id);
      void cancelFullscreenNotification(id);
      await claimDetails();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("req.errAccept"));
    } finally {
      setBusy(false);
    }
  };

  const retryDetails = async () => {
    setBusy(true);
    setError("");
    try {
      await claimDetails();
    } catch {
      setError(t("req.detailError"));
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: "onway" | "arrived" | "completed") => {
    if (!id) return;
    if (status === "completed" && !window.confirm(t("req.confirmComplete"))) return;
    setBusy(true);
    setError("");
    try {
      await updateDoc(doc(db, "sos_requests", id), { status });
    } catch {
      setError(t("req.errStatus"));
    } finally {
      setBusy(false);
    }
  };

  const cancelJob = async () => {
    if (!id) return;
    if (!cancelReason.trim()) {
      setError(t("req.errReason"));
      return;
    }
    if (!window.confirm(t("req.cancelConfirm"))) return;
    setBusy(true);
    setError("");
    try {
      await updateDoc(doc(db, "sos_requests", id), {
        status: "cancelled",
        cancelReason: cancelReason.trim(),
      });
    } catch {
      setError(t("req.errCancel"));
    } finally {
      setBusy(false);
    }
  };

  if (notFound) {
    return (
      <div className="page">
        <h1>{t("ui.notFoundTitle")}</h1>
        <button onClick={() => navigate("/")}>{t("ui.back")}</button>
      </div>
    );
  }
  if (!req) {
    return (
      <div className="page">
        <p className="muted">{t("ui.loadingRequest")}</p>
      </div>
    );
  }

  const mine = req.mechanicId === user?.uid;
  const isHeld = profile?.status === "held";
  const takenByOther = !mine && req.status !== "pending";
  const requestId = id ?? req.id;
  const realDistance =
    profile?.lat != null &&
    profile?.lng != null &&
    req.approxLat != null &&
    req.approxLng != null
      ? distanceKm(profile.lat, profile.lng, req.approxLat, req.approxLng)
      : null;
  const mapsUrl =
    details?.exactLat != null && details?.exactLng != null
      ? `https://www.google.com/maps/dir/?api=1&destination=${details.exactLat},${details.exactLng}`
      : req.approxLat != null && req.approxLng != null
        ? `https://www.google.com/maps/dir/?api=1&destination=${req.approxLat},${req.approxLng}`
        : null;
  const isActiveMine =
    mine && (req.status === "accepted" || req.status === "onway" || req.status === "arrived");

  return (
    <div className="page">
      <div className="topbar">
        <button
          type="button"
          className="ghost back"
          onClick={() => navigate("/")}
          aria-label={t("backPlain")}
        >
          ‹
        </button>
        <div className="topbar-copy">
          <h1>{t("ui.requestDetail")}</h1>
          <p>
            #{requestId.slice(0, 6).toUpperCase()} · {statusLabel(req.status)}
          </p>
        </div>
      </div>

      <div className="card request-summary">
        <div className="request-summary-top">
          <span className="service-icon" aria-hidden="true">
            {serviceIcon(req.category)}
          </span>
          <span
            className={`badge ${
              req.status === "cancelled"
                ? "danger"
                : req.status !== "pending"
                  ? "success"
                  : ""
            }`}
          >
            {req.status === "pending" ? t("ui.requestNew") : statusLabel(req.status)}
          </span>
        </div>
        <h1>{categoryLabel(req.category)}</h1>
        <p className="muted">{req.areaText || t("areaMissing")}</p>
        <div className="stats">
          <div>
            <strong>{realDistance != null ? realDistance.toFixed(1) : "—"}</strong>
            <span>{t("ui.km")}</span>
          </div>
          <div>
            <strong>—</strong>
            <span>{t("ui.travelTime")}</span>
          </div>
          <div>
            <strong>{t("ui.car")}</strong>
            <span>{t("ui.vehicle")}</span>
          </div>
        </div>
      </div>

      {req.description && (
        <div className="detail-section">
          <h2>{t("ui.driverProblem")}</h2>
          <div className="quote">“{req.description}”</div>
        </div>
      )}

      {takenByOther && (
        <div className="notice">
          <span className="notice-icon" aria-hidden="true">⚠</span>
          <p>{req.status === "cancelled" ? t("req.cancelledMsg") : t("req.acceptedOther")}</p>
        </div>
      )}

      {mine && req.status === "completed" && (
        <div className="notice success">
          <span className="notice-icon" aria-hidden="true">✓</span>
          <p>
            {t("req.completedMsg")}
            {req.rating ? t("req.rated", { n: req.rating }) : ""}
          </p>
        </div>
      )}

      {mine && req.status === "cancelled" && (
        <div className="notice">
          <span className="notice-icon" aria-hidden="true">⚠</span>
          <p>
            {req.cancelReason
              ? t("req.cancelledByMe", { n: req.cancelReason })
              : t("req.cancelledMsg")}
          </p>
        </div>
      )}

      {req.status === "pending" && (
        <div className="detail-section">
          <h2>{t("ui.serviceInfo")}</h2>
          <div className="card service-info">
            <div className="info-line">
              <i>🔧</i>
              <div>
                <strong>
                  {t("ui.visitingCharge", {
                    n: profile?.charges || t("ui.confirmCharge"),
                  })}
                </strong>
                <span>{t("ui.confirmCharge")}</span>
              </div>
            </div>
            <div className="info-line">
              <i>📍</i>
              <div>
                <strong>{req.areaText || t("areaGps")}</strong>
                <span>{t("ui.exactAfterAccept")}</span>
              </div>
            </div>
          </div>
          <div className="privacy-note">
            <span aria-hidden="true">🔒</span>
            <span>{t("ui.driverPrivacy")}</span>
          </div>
          {isHeld && <p className="error">{t("req.holdAccept")}</p>}
        </div>
      )}

      {isActiveMine && (
        <>
          <div className="topbar" style={{ marginTop: 2 }}>
            <div className="topbar-copy">
              <h1>{t("ui.activeJob")}</h1>
              <p>
                #{requestId.slice(0, 6).toUpperCase()} · {categoryLabel(req.category)}
              </p>
            </div>
            <span className="badge success">{statusLabel(req.status)}</span>
          </div>
          <h2>{t("ui.driverReach")}</h2>
          <div className="stepper">
            {[
              ["1", t("ui.stepAccepted")],
              ["2", t("ui.stepOnway")],
              ["3", t("ui.stepArrived")],
              ["4", t("ui.stepComplete")],
            ].map(([n, l], i) => (
              <div
                className={`step ${
                  i <= ["accepted", "onway", "arrived", "completed"].indexOf(req.status)
                    ? "active"
                    : ""
                }`}
                key={n}
              >
                <b>{n}</b>
                {l}
              </div>
            ))}
          </div>

          <div className="map-card">
            <span className="map-label">{t("ui.illustrativeMap")}</span>
            <span className="map-pin">
              <span>📍</span>
            </span>
            {realDistance != null && (
              <span className="map-distance">
                {t("ui.distanceAway", { n: realDistance.toFixed(1) })}
              </span>
            )}
          </div>

          {details ? (
            <div className="card driver-card">
              <div className="between">
                <div className="row" style={{ alignItems: "center" }}>
                  <span className="driver-avatar">
                    {(details.driverName || "DR").trim().slice(0, 2).toUpperCase()}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <strong>{details.driverName || "Driver"}</strong>
                    <p className="muted">
                      {details.driverPhone || t("req.driverDetail")}
                    </p>
                  </div>
                </div>
              </div>
              <hr />
              <div className="driver-location">📍 {req.areaText || t("areaGps")}</div>
              <div className="driver-actions">
                {details.driverPhone && (
                  <a className="btn-link ghost" href={`tel:${details.driverPhone}`}>
                    {t("ui.call")}
                  </a>
                )}
                {mapsUrl && (
                  <a
                    className="btn-link ghost"
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("ui.navigate")}
                  </a>
                )}
              </div>
            </div>
          ) : detailsError ? (
            <div className="error">
              <p>{t("ui.detailsLoadError")}</p>
              <button
                type="button"
                className="ghost small"
                style={{ marginTop: 8 }}
                disabled={busy}
                onClick={retryDetails}
              >
                {t("ui.retry")}
              </button>
            </div>
          ) : (
            <div className="card pad">
              <p className="muted">{t("req.detailLoading")}</p>
            </div>
          )}
        </>
      )}

      {req.status === "pending" && (
        <div className="sticky-cta">
          <button type="button" onClick={accept} disabled={busy || isHeld}>
            {busy ? t("ui.accepting") : t("ui.acceptRequest")}
          </button>
        </div>
      )}
      {mine && req.status === "accepted" && (
        <div className="sticky-cta">
          <button type="button" onClick={() => setStatus("onway")} disabled={busy}>
            {t("ui.goOnway")}
          </button>
        </div>
      )}
      {mine && req.status === "onway" && (
        <div className="sticky-cta">
          <button type="button" onClick={() => setStatus("arrived")} disabled={busy}>
            {t("ui.arrived")}
          </button>
        </div>
      )}
      {mine && req.status === "arrived" && (
        <div className="sticky-cta">
          <button type="button" onClick={() => setStatus("completed")} disabled={busy}>
            {t("ui.completeJob")}
          </button>
        </div>
      )}

      {isActiveMine && (
        <div className="card pad stack">
          <label>{t("ui.cancelJob")}</label>
          <input
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder={t("ui.cancelReasonPh")}
          />
          <button
            type="button"
            className="danger-ghost"
            disabled={busy}
            onClick={cancelJob}
          >
            {t("ui.cancelJobBtn")}
          </button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  );
}
