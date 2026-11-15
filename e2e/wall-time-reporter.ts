import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class WallTimeReporter implements Reporter {
  private started = Date.now();
  private durations: { title: string; ms: number }[] = [];

  printsToStdio() {
    return false;
  }

  onTestEnd(test: TestCase, result: TestResult) {
    this.durations.push({
      title: test.titlePath().slice(1).join(" › "),
      ms: result.duration,
    });
  }

  onEnd() {
    const seconds = ((Date.now() - this.started) / 1000).toFixed(1);
    const slowest = [...this.durations].sort((a, b) => b.ms - a.ms).slice(0, 5);
    console.log("\nSlowest tests:");
    for (const s of slowest) {
      console.log(`  ${(s.ms / 1000).toFixed(1)}s  ${s.title}`);
    }
    const perFile = new Map<string, number>();
    for (const d of this.durations) {
      const file = d.title.split(" › ")[1] ?? d.title;
      perFile.set(file, (perFile.get(file) ?? 0) + d.ms);
    }
    console.log("Busy time per spec file:");
    for (const [file, ms] of [...perFile].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${(ms / 1000).toFixed(0)}s  ${file}`);
    }
    console.log(`e2e wall time: ${seconds}s (budget 60s)`);
  }
}
