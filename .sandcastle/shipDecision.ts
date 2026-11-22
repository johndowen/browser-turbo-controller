export type ShipFacts = {
  setting: string | undefined;
  branch: string;
  loopFailed: boolean;
  behindMain: boolean;
  commitsAhead: number;
};

export type ShipDecision = { ship: boolean; reason: string };

const NEVER_PUSHED = ["main", "release"];

export function decideShip(facts: ShipFacts): ShipDecision {
  if ((facts.setting ?? "").trim().toLowerCase() === "off") {
    return {
      ship: false,
      reason:
        "not shipped: FACTORY_SHIP=off. Run scripts/factory/ship.sh when you are ready.",
    };
  }
  if (NEVER_PUSHED.includes(facts.branch) || facts.branch === "") {
    return {
      ship: false,
      reason: `not shipped: the factory never pushes ${facts.branch || "a detached HEAD"}. Work on a feature branch.`,
    };
  }
  if (facts.loopFailed) {
    return {
      ship: false,
      reason:
        "not shipped: the loop failed or a ticket did not finish. Fix it, launch again, and it ships when everything is done.",
    };
  }
  if (facts.behindMain) {
    return {
      ship: false,
      reason: `not shipped: ${facts.branch} is behind origin/main. Merge origin/main into it, then run scripts/factory/ship.sh.`,
    };
  }
  if (facts.commitsAhead <= 0) {
    return {
      ship: false,
      reason: `not shipped: ${facts.branch} has nothing beyond origin/main. Nothing to do.`,
    };
  }
  return {
    ship: true,
    reason: `shipping ${facts.commitsAhead} commit(s) from ${facts.branch}: pushing the branch and opening or updating its pull request.`,
  };
}
