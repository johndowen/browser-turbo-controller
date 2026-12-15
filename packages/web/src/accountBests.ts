import type { PowerBest } from "@turbo/core";

export interface AccountBestsAnswer {
  readonly bests: readonly PowerBest[];
  readonly uncounted: number;
}
