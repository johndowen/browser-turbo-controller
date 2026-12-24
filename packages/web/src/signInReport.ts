import { reportCrash } from "./errorReporting.js";

export type SignInStep = "start" | "download";

export const signInError = (step: SignInStep, cause: unknown): Error =>
  new Error(
    `Sign-in ${step} failed: ${cause instanceof Error ? cause.message : String(cause)}`,
  );

export const startSignIn = async <T>(
  run: () => Promise<T>,
  report: (error: unknown) => void = reportCrash,
): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    report(signInError("start", error));
    throw error;
  }
};
