import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { t } from "../lib/i18n";
import {
  getPermissionRows,
  markPermissionsDone,
  permissionsDone,
  requestPermission,
  type PermissionKind,
  type PermissionRow,
} from "../lib/permissions";

const META: Record<
  PermissionKind,
  { icon: string; title: string; subtitle: string; optional?: boolean }
> = {
  notifications: {
    icon: "🔔",
    title: "ui.notifications",
    subtitle: "ui.alertReason",
  },
  fullScreen: {
    icon: "🚨",
    title: "ui.fullScreenAlert",
    subtitle: "ui.fullScreenReason",
    optional: true,
  },
  overlay: {
    icon: "🪟",
    title: "ui.popup",
    subtitle: "ui.popupReason",
    optional: true,
  },
  battery: {
    icon: "🔋",
    title: "ui.background",
    subtitle: "ui.backgroundReason",
  },
  autostart: {
    icon: "↻",
    title: "ui.autostart",
    subtitle: "ui.autostartReason",
    optional: true,
  },
};

export default function PermissionsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<PermissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(false);

  const onboarding = !permissionsDone();

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await getPermissionRows());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    const onVis = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  const required = rows.filter((r) => !META[r.kind].optional);
  const ready = required.filter((r) => r.state !== "missing").length;
  const all = required.length > 0 && ready === required.length;

  const done = () => {
    if (all) {
      markPermissionsDone();
      navigate("/", { replace: true });
    } else {
      setConfirm(true);
    }
  };

  const handleTap = async (kind: PermissionKind) => {
    await requestPermission(kind);
    await refresh();
  };

  return (
    <div className="page">
      <div className="topbar">
        {!onboarding && (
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
          <h1>{t("ui.alertTitle")}</h1>
          <p>{t("ui.alertSubtitle")}</p>
        </div>
      </div>

      <h1 style={{ fontSize: 28, fontWeight: 700 }}>
        {t("ui.alertHeadline").split("\n").map((line, i) => (
          <span key={i}>
            {i > 0 && <br />}
            {line}
          </span>
        ))}
      </h1>
      <p className="muted">{t("ui.alertDescription")}</p>

      <div className="progress-copy">
        <strong>{t("ui.readyCount", { ready, total: required.length || 2 })}</strong>
        <span>{t("ui.requestAlerts")}</span>
      </div>
      <div className="progress">
        <i style={{ width: `${required.length ? (ready / required.length) * 100 : 0}%` }} />
      </div>

      <div className="stack">
        {rows.map((r) => {
          const m = META[r.kind];
          const ok = r.state !== "missing";
          return (
            <button
              type="button"
              className={`perm-row ${ok ? "ok" : ""}`}
              key={r.kind}
              onClick={() => void handleTap(r.kind)}
            >
              <span className="perm-icon" aria-hidden="true">
                {m.icon}
              </span>
              <span className="perm-text">
                <strong>{t(m.title)}</strong>
                <span>
                  {t(m.subtitle)}
                  {r.kind === "autostart" && r.state === "notNeeded"
                    ? ` ${t("perm.notNeeded")}`
                    : r.kind === "autostart"
                      ? ` ${t("perm.autostartNote")}`
                      : ""}
                </span>
              </span>
              <span className={`perm-state ${ok ? "ok" : ""}`}>
                {ok
                  ? t("ui.readyLabel")
                  : m.optional
                    ? t("ui.optional")
                    : t("ui.settingsOpen")}
              </span>
            </button>
          );
        })}
      </div>

      {confirm && (
        <div className="notice">
          <span className="notice-icon" aria-hidden="true">⚠</span>
          <div style={{ flex: 1 }}>
            <strong>{t("ui.someOff")}</strong>
            <p>{t("ui.backgroundMiss")}</p>
            <div className="row" style={{ marginTop: 10 }}>
              <button
                type="button"
                onClick={() => {
                  markPermissionsDone();
                  navigate("/", { replace: true });
                }}
              >
                {t("ui.proceedAnyway")}
              </button>
              <button type="button" className="ghost" onClick={() => setConfirm(false)}>
                {t("ui.fixFirst")}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={`sticky-cta ${onboarding ? "no-nav" : ""}`}>
        <button type="button" onClick={done} disabled={loading}>
          {all ? t("ui.completeSetup") : t("ui.statusCheck")}
        </button>
        <p className="muted" style={{ textAlign: "center", marginTop: 7 }}>
          {t("ui.permissionNote")}
        </p>
      </div>
    </div>
  );
}
