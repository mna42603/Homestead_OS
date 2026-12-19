import type { DataOwner } from "./dataPlatform";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { Component, Suspense, type ReactNode } from "react";

function OwnerGate({owners,children}:{owners:DataOwner[];children:ReactNode}) { productionDataPlatform.requireOwners(owners); return children; }

export class DeferredPage extends Component<{ children: ReactNode; owners?: DataOwner[] }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <section className="planning-panel" role="alert"><h2>This page could not open</h2><p>Check your connection to your homestead, then retry loading this page.</p><button onClick={() => void productionDataPlatform.retryOwnerLoads().then(() => this.setState({failed:false})).catch(() => undefined)}>Retry page</button><button onClick={() => window.location.reload()}>Reload page</button></section>;
    return <Suspense fallback={<section role="status" className="planning-panel"><h2>Opening this page…</h2><p>Loading the page controls.</p></section>}><OwnerGate owners={this.props.owners ?? []}>{this.props.children}</OwnerGate></Suspense>;
  }
}
