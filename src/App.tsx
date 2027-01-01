import { BrowserRouter, Routes, Route, Navigate, useNavigate, Link, useLocation } from "react-router-dom";
import { useEffect, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { AuthProvider, useAuth } from "./lib/auth";
import { permissionsDone } from "./lib/permissions";
import { readLaunchAction } from "./lib/fullscreenNotify";
import LoginPage from "./pages/LoginPage";
import ProfilePage from "./pages/ProfilePage";
import PermissionsPage from "./pages/PermissionsPage";
import HomePage from "./pages/HomePage";
import RequestPage from "./pages/RequestPage";
import JobsPage from "./pages/JobsPage";
import { t } from "./lib/i18n";

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page"><p className="muted">{t("loading")}</p></div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireProfile({ children }: { children: ReactNode }) {
  const { profile, loading } = useAuth();
  if (loading) return <div className="page"><p className="muted">{t("loading")}</p></div>;
  if (!profile) return <Navigate to="/profile" replace />;
  return <>{children}</>;
}

// One-time onboarding gate for the Permissions screen. Only Home is gated:
// /request/:id must stay reachable from a tapped notification even if the
// mechanic skipped permissions.
function RequirePermissions({ children }: { children: ReactNode }) {
  if (!permissionsDone()) return <Navigate to="/permissions" replace />;
  return <>{children}</>;
}

// Handles notification taps and full-screen Accept launches at app level so
// they work from any tab as well as on cold start.
function SosNotificationTapHandler() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    let listener: { remove: () => Promise<void> } | null = null;

    LocalNotifications.addListener(
      "localNotificationActionPerformed",
      (e) => {
        const id = (e.notification.extra as { requestId?: string } | undefined)?.requestId;
        if (id) navigate(`/request/${id}`);
      },
    )
      .then((l) => {
        if (cancelled) void l.remove();
        else listener = l;
      })
      .catch(() => {});

    const checkLaunch = async () => {
      const launch = await readLaunchAction();
      if (!cancelled && launch?.requestId) {
        navigate(`/request/${launch.requestId}`);
      }
    };
    void checkLaunch();
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkLaunch();
    };
    window.addEventListener("focus", checkLaunch);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", checkLaunch);
      document.removeEventListener("visibilitychange", onVisible);
      void listener?.remove();
    };
  }, [navigate]);
  return null;
}

function BottomNav() {
  const { user, profile, loading } = useAuth();
  const location = useLocation();
  if (!user) return null;
  if (location.pathname === "/login") return null;
  if (!loading && !profile && location.pathname === "/profile") return null;
  if (location.pathname === "/permissions" && !permissionsDone()) return null;

  const items = [
    { to: "/", icon: "⌂", label: t("nav.requests") },
    { to: "/jobs", icon: "▤", label: t("nav.jobs") },
    { to: "/profile", icon: "●", label: t("nav.profile") },
    { to: "/permissions", icon: "🔔", label: t("nav.alerts") },
  ];
  return (
    <nav className="bottom-nav">
      {items.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          className={
            location.pathname === item.to ||
            (item.to === "/" && location.pathname.startsWith("/request/"))
              ? "on"
              : ""
          }
        >
          <span aria-hidden="true">{item.icon}</span>
          <br />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <SosNotificationTapHandler />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/profile"
            element={
              <RequireAuth>
                <ProfilePage />
              </RequireAuth>
            }
          />
          <Route
            path="/permissions"
            element={
              <RequireAuth>
                <RequireProfile>
                  <PermissionsPage />
                </RequireProfile>
              </RequireAuth>
            }
          />
          <Route
            path="/"
            element={
              <RequireAuth>
                <RequireProfile>
                  <RequirePermissions>
                    <HomePage />
                  </RequirePermissions>
                </RequireProfile>
              </RequireAuth>
            }
          />
          <Route
            path="/request/:id"
            element={
              <RequireAuth>
                <RequireProfile>
                  <RequestPage />
                </RequireProfile>
              </RequireAuth>
            }
          />
          <Route
            path="/jobs"
            element={
              <RequireAuth>
                <RequireProfile>
                  <JobsPage />
                </RequireProfile>
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <BottomNav />
      </BrowserRouter>
    </AuthProvider>
  );
}
