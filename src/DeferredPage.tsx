import { Component, Suspense, type ReactNode } from "react";

export class DeferredPage extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <section className="planning-panel" role="alert"><h2>This page could not open</h2><p>Check your connection to your homestead, then reload to try again.</p><button onClick={() => window.location.reload()}>Reload page</button></section>;
    return <Suspense fallback={<section role="status" className="planning-panel"><h2>Opening this page…</h2><p>Loading the page controls.</p></section>}>{this.props.children}</Suspense>;
  }
}
