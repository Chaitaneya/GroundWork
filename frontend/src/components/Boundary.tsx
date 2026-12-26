import { Component, type ReactNode } from "react";

/** If something breaks, say so and offer a way on. React would otherwise
 *  leave an empty screen. */
export default class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main role="alert" className="mx-auto flex min-h-dvh max-w-lg flex-col items-start justify-center p-6">
        <h1 className="text-title font-bold">Something broke on our side.</h1>
        <p className="mt-3 text-body">Your files are safe: a PDF you opened never left your device, and your library is saved. Reload to carry on.</p>
        <button type="button" onClick={() => location.reload()} className="btn btn-primary mt-7">
          Reload the page
        </button>
      </main>
    );
  }
}
