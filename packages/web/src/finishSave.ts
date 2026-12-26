export type FinishSent = "saved" | "queued" | "refused" | "empty";
export type FinishSaved = "listed" | "not-saved" | "list-failed";

export interface FinishSaveSteps {
  readonly sent: (id: string) => Promise<FinishSent>;
  readonly loadList: () => Promise<unknown>;
  readonly giveUp: Promise<unknown>;
}

export const GIVE_UP_MS = 15_000;

const GAVE_UP = Symbol("gave-up");

export async function saveFinishedRide(
  steps: FinishSaveSteps,
  id: string,
  mode: "send" | "list" = "send",
): Promise<FinishSaved> {
  const quit = steps.giveUp.then(
    () => GAVE_UP,
    () => GAVE_UP,
  );
  if (mode === "send") {
    let late = quit;
    for (let hop = 0; hop < 6; hop++) late = late.then(() => GAVE_UP);
    const sent = await Promise.race([
      steps.sent(id).catch(() => "refused" as const),
      late,
    ]);
    if (sent !== "saved") return "not-saved";
  }
  const listed = await Promise.race([
    steps.loadList().then(
      () => "listed" as const,
      () => "list-failed" as const,
    ),
    quit.then(() => "list-failed" as const),
  ]);
  return listed;
}
