import type { ProjectHooks } from "../../node_modules/@johndowen/software-factory/factory/.sandcastle/projectHooks.ts";
import { spotifyEnv } from "./spotifyEnv.ts";

export const hooks: ProjectHooks = {
  sandboxEnv: (read) => spotifyEnv(read),
  buildEnv: () => ({
    VITE_SPOTIFY_CLIENT_ID: "e2e-client",
    VITE_CLERK_PUBLISHABLE_KEY: "pk_test_e2e",
  }),
};
