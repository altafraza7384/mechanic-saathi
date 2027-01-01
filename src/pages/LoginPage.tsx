import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { signInWithGoogle } from "../lib/googleAuth";
import { getLanguage, setLanguage, t, LANGUAGES, type Language } from "../lib/i18n";

export default function LoginPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lang, setLang] = useState<Language>(getLanguage());
  const [showTerms, setShowTerms] = useState(false);

  if (loading) return <div className="page"><p className="muted">{t("loading")}</p></div>;
  if (user) return <Navigate to="/" replace />;

  const choose = (l: Language) => {
    setLanguage(l);
    setLang(l);
  };

  const google = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await signInWithGoogle();
      if (result !== "cancelled") navigate("/", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("login.googleFail"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page login-page">
      <div className="login-hero">
        <div className="brand-mark">
          <img src="/icon-192.png" alt="Mechanic Saathi logo" />
        </div>
        <div className="brand-kicker" style={{ marginTop: 22, color: "#fac800" }}>
          {t("ui.brand")}
        </div>
        <h1>
          {t("ui.loginHero").split("\n").map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
        </h1>
        <p>{t("ui.loginHeroDesc")}</p>
        <div className="login-meta">
          <span>{t("ui.nearbyRequests")}</span>
          <span>{t("ui.yourServices")}</span>
        </div>
      </div>

      <div className="login-section">
        <h2>{t("ui.start")}</h2>
        <p className="muted">{t("ui.signInDesc")}</p>
        <button className="google-btn" onClick={google} disabled={busy}>
          <b>G</b>
          {busy ? t("ui.googleBusy") : t("ui.googleContinue")}
        </button>
        <div className="login-trust">
          <span aria-hidden="true">✓</span>
          <div>
            <strong>{t("ui.nextStep")}</strong>
            <p className="muted">{t("ui.nextStepDesc")}</p>
          </div>
        </div>
        <p className="muted" style={{ textAlign: "center" }}>
          {t("ui.continueTerms")}
        </p>
        <div className="chips">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              className={lang === l.code ? "chip on" : "chip"}
              onClick={() => choose(l.code)}
            >
              <span>{l.label}</span>
              <span>{lang === l.code ? "✓" : ""}</span>
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
      </div>

      <div className="login-footer">
        <span>{t("ui.roadsideHelp")}</span>
        <button type="button" className="text-link" onClick={() => setShowTerms(true)}>
          {t("ui.termsView")}
        </button>
      </div>

      {showTerms && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setShowTerms(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>{t("ui.termsTitle")}</h2>
            <p className="muted">{t("ui.termsBody")}</p>
            <button type="button" onClick={() => setShowTerms(false)}>
              {t("ui.close")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
