import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { Link } from "react-router-dom";
import { db } from "../lib/firebase";
import { useAuth } from "../lib/auth";
import { categoryLabel, type SosRequest } from "../lib/types";
import { t, statusLabel } from "../lib/i18n";

function serviceIcon(c: string) {
  if (c === "battery") return "🔋";
  if (c === "towing") return "🚛";
  if (c === "other" || c === "custom") return "🔧";
  return "🚗";
}

function initials(name?: string | null) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "MS";
  return parts.map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}

function formatDate(raw: unknown): string {
  if (!raw) return "";
  try {
    const val =
      typeof raw === "object" && raw !== null && "toDate" in raw
        ? (raw as { toDate: () => Date }).toDate()
        : new Date(String(raw));
    if (Number.isNaN(val.getTime())) return "";
    return val.toLocaleDateString("en-IN");
  } catch {
    return "";
  }
}

export default function JobsPage() {
  const { user, profile } = useAuth();
  const [jobs, setJobs] = useState<SosRequest[]>([]);
  const [tab, setTab] = useState<"active" | "completed">("active");
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(
      query(collection(db, "sos_requests"), where("mechanicId", "==", user.uid)),
      (s) => {
        setError(false);
        const rows = s.docs.map((d) => ({ id: d.id, ...d.data() }) as SosRequest);
        rows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        setJobs(rows);
      },
      () => setError(true),
    );
  }, [user]);

  const active = jobs.filter((j) =>
    ["accepted", "onway", "arrived"].includes(j.status),
  );
  const completed = jobs.filter((j) =>
    ["completed", "cancelled"].includes(j.status),
  );
  const shown = tab === "active" ? active : completed;

  return (
    <div className="page">
      <div className="between">
        <div className="header-brand">
          <img src="/icon-192.png" alt="Mechanic Saathi" className="header-logo" />
          <div>
            <div className="brand-kicker" style={{ fontSize: 11 }}>
              {t("ui.brand")}
            </div>
            <p className="muted">{t("ui.allRequests")}</p>
          </div>
        </div>
        <div className="profile-initial">{initials(profile?.name)}</div>
      </div>

      <div className="between">
        <h1>{t("ui.jobs")}</h1>
        <span className="badge success">{t("ui.total", { n: jobs.length })}</span>
      </div>

      <div className="card" style={{ padding: 4, display: "flex", gap: 4 }}>
        <button
          type="button"
          className={tab === "active" ? "" : "ghost"}
          style={{ minHeight: 44 }}
          onClick={() => setTab("active")}
        >
          {t("ui.active", { n: active.length })}
        </button>
        <button
          type="button"
          className={tab === "completed" ? "" : "ghost"}
          style={{ minHeight: 44 }}
          onClick={() => setTab("completed")}
        >
          {t("ui.completed")}
        </button>
      </div>

      <div className="history-hero">
        <div>
          <strong>{completed.filter((j) => j.status === "completed").length}</strong>
          <span>{t("ui.completedJobs")}</span>
        </div>
        <div style={{ textAlign: "right" }}>
          <strong>{tab === "active" ? t("ui.tabActive") : t("ui.tabHistory")}</strong>
          <span>{t("ui.serviceHistory")}</span>
        </div>
      </div>

      {error && <p className="error">{t("jobs.loadError")}</p>}

      {shown.length === 0 ? (
        <div className="card pad">
          <p className="muted">
            {tab === "active" ? t("ui.noActive") : t("ui.noCompleted")}
          </p>
        </div>
      ) : (
        <div className="card pad">
          {shown.map((j) => {
            const dateStr = formatDate(j.created_at);
            return (
              <Link key={j.id} to={`/request/${j.id}`} className="history-row">
                <span className="service-icon" aria-hidden="true">
                  {serviceIcon(j.category)}
                </span>
                <div>
                  <strong>{categoryLabel(j.category)}</strong>
                  <p>
                    {j.areaText || t("areaMissing")} · #{j.id.slice(0, 6).toUpperCase()}
                    {dateStr ? ` · ${dateStr}` : ""}
                  </p>
                </div>
                <span
                  className={`badge ${j.status === "cancelled" ? "danger" : "success"}`}
                >
                  {statusLabel(j.status)}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <div className="notice info">
        <span className="notice-icon" aria-hidden="true">ℹ</span>
        <p>{t("ui.historyNote")}</p>
      </div>
    </div>
  );
}
