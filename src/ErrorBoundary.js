import { Component } from "react";
import Signaler, { noterErreur } from "./Signaler";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("ErrorBoundary caught:", error, info);
    noterErreur(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="donnees" style={{ padding: "24px 16px" }}>
        <div className="donnees-bloc">
          <h3>Cet écran a eu un problème</h3>
          <p>Tes données sont intactes.</p>
          <button type="button" className="suivi-btn suivi-btn--plein" onClick={() => window.location.reload()}>Recharger Swochi</button>
        </div>
        <Signaler ouvertDepart />
      </div>
    );
  }
}

export default ErrorBoundary;
