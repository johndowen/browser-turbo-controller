import { Component, type ReactNode } from "react";
import { Button, EmptyState } from "./components.js";
import { reportCrash } from "./errorReporting.js";

export function CrashScreen() {
  return (
    <main id="main" tabIndex={-1} className="crash-screen">
      <EmptyState
        title="Something went wrong"
        actions={
          <Button
            variant="primary"
            autoFocus
            onClick={() => window.location.reload()}
          >
            Reload
          </Button>
        }
      />
    </main>
  );
}

type State = { crashed: boolean };

export class CrashBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { crashed: false };

  static getDerivedStateFromError(): State {
    return { crashed: true };
  }

  componentDidCatch(error: unknown) {
    reportCrash(error);
  }

  render() {
    return this.state.crashed ? <CrashScreen /> : this.props.children;
  }
}

export function CrashTest(): ReactNode {
  throw new Error("Crash on purpose");
}
