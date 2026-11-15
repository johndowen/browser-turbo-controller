declare const __COMMIT_SHA__: string;
declare const __CRASH_TEST__: boolean;

interface ImportMetaEnv {
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
}
