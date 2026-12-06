"use client";

import { useState } from "react";
import { PageHeading } from "@/shared/ui/page-heading/page-heading";
import { nestBackend, useApi } from "@/views/backend/ui/live-staff";
import "./security-page.css";

type TwoFactorStatus = {
  enabled: boolean;
  authenticatorConfigured: boolean;
  recoveryCodesLeft: number;
};
type AuthenticatorSetup = { secret: string; authenticatorUri: string };
type RecoveryCodeResult = { enabled: boolean; recoveryCodes: string[] };

export function LiveSecurityPage() {
  const { data: status, error: statusError, reload } =
    useApi<TwoFactorStatus>("auth/two-factor", "nest");
  const [setup, setSetup] = useState<AuthenticatorSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function beginSetup() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setSetup(await nestBackend<AuthenticatorSetup>("auth/two-factor/setup", "POST", {}));
      setCode("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось начать настройку.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await nestBackend<RecoveryCodeResult>("auth/two-factor/enable", "POST", { code: code.trim() });
      setSetup(null);
      setRecoveryCodes(result.recoveryCodes);
      setCode("");
      setNotice("Двухфакторная защита включена. Сохраните коды восстановления.");
      reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось включить двухфакторную защиту.");
    } finally {
      setBusy(false);
    }
  }

  async function regenerateCodes() {
    setBusy(true);
    setError("");
    try {
      const result = await nestBackend<RecoveryCodeResult>("auth/two-factor/recovery-codes", "POST", { code: code.trim() });
      setRecoveryCodes(result.recoveryCodes);
      setCode("");
      setNotice("Коды обновлены. Предыдущие коды больше не работают.");
      reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось обновить коды.");
    } finally {
      setBusy(false);
    }
  }

  async function disableAuthenticator() {
    if (!window.confirm("Отключить двухфакторную защиту для аккаунта?")) return;
    setBusy(true);
    setError("");
    try {
      await nestBackend("auth/two-factor/disable", "POST", { code: code.trim() });
      setSetup(null);
      setRecoveryCodes(null);
      setCode("");
      setNotice("Двухфакторная защита отключена.");
      reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось отключить защиту.");
    } finally {
      setBusy(false);
    }
  }

  async function copyRecoveryCodes() {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setNotice("Коды восстановления скопированы.");
    } catch {
      setError("Не удалось скопировать коды. Выделите их и скопируйте вручную.");
    }
  }

  return (
    <div className="security-page">
      <PageHeading title="Безопасность аккаунта" breadcrumbs={[{ label: "Безопасность" }]} />
      {statusError && <section className="panel" role="alert">{statusError}</section>}
      <section className="panel security-card" aria-labelledby="authenticator-title">
        <h2 id="authenticator-title">Двухфакторная защита</h2>
        <p>При входе потребуется одноразовый код из приложения-аутентификатора или код восстановления.</p>
        {status ? (
          <p className={status.enabled ? "security-state security-state--enabled" : "security-state"}>
            Статус: {status.enabled ? "включена" : "выключена"}
            {status.enabled && ` · Осталось кодов восстановления: ${status.recoveryCodesLeft}`}
          </p>
        ) : !statusError ? <p role="status">Загрузка настроек безопасности…</p> : null}

        {!status?.enabled && !setup && (
          <button className="primary-button" onClick={() => void beginSetup()} disabled={busy || !status}>
            Настроить приложение-аутентификатор
          </button>
        )}

        {setup && !status?.enabled && (
          <div className="security-setup">
            <h3>Добавьте аккаунт в приложение</h3>
            <p>В приложении выберите ручной ввод ключа и укажите этот секрет. Затем введите сгенерированный приложением код.</p>
            <label className="security-secret">Секретный ключ<input readOnly value={setup.secret} onFocus={(event) => event.currentTarget.select()} /></label>
            <details>
              <summary>Показать ссылку настройки</summary>
              <code className="security-uri">{setup.authenticatorUri}</code>
            </details>
            <form onSubmit={confirmSetup} className="security-code-form">
              <label>Код из приложения<input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required /></label>
              <button className="primary-button" disabled={busy}>{busy ? "Проверяем…" : "Включить защиту"}</button>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => setSetup(null)}>Отмена</button>
            </form>
          </div>
        )}

        {status?.enabled && (
          <div className="security-setup">
            <label>Код из приложения или код восстановления<input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" maxLength={11} required /></label>
            <div className="security-actions">
              <button type="button" className="secondary-button" disabled={busy || !code.trim()} onClick={() => void regenerateCodes()}>{busy ? "Проверяем…" : "Выпустить новые коды"}</button>
              <button type="button" className="danger-button" disabled={busy || !code.trim()} onClick={() => void disableAuthenticator()}>{busy ? "Проверяем…" : "Отключить защиту"}</button>
            </div>
          </div>
        )}

        {recoveryCodes && (
          <section className="security-recovery" aria-live="polite">
            <h3>Коды восстановления</h3>
            <p>Сохраните их сейчас. Каждый код можно использовать один раз; после закрытия этой страницы посмотреть их снова нельзя.</p>
            <ul className="security-recovery-list">{recoveryCodes.map((item) => <li key={item}><code>{item}</code></li>)}</ul>
            <button type="button" className="secondary-button" onClick={() => void copyRecoveryCodes()}>Скопировать коды</button>
          </section>
        )}
        {error && <p role="alert" className="security-error">{error}</p>}
        <p role="status">{notice}</p>
      </section>
    </div>
  );
}
