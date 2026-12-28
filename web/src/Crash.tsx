// Last resort: a render or a lazy download failed, which would leave a blank page.
import { Component, ReactNode } from "react";
import { t } from "./i18n";

export default class Crash extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.warn("[aterriza] X-UI", error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1>{t("La página no pudo cargar", "The page could not load")}</h1>
        <p>{t("Actualízala. Si se repite, revisa tu internet o avisa al organizador.", "Reload it. If it happens again, check your connection or tell the organizer.")}</p>
        <button className="primary" onClick={() => window.location.reload()}>{t("Actualizar", "Reload")}</button>
        <p className="errcode">{t("Código", "Code")} X-UI</p>
      </div>
    );
  }
}
