import {
  factoryPackageEnv,
  readTokenFromEnvFile,
} from "../../factory/.sandcastle/factoryPackage.ts";
import type { ProjectHooks } from "../../factory/.sandcastle/projectHooks.ts";
import { spotifyEnv } from "./spotifyEnv.ts";

export const hooks: ProjectHooks = {
  sandboxEnv: (read) => ({
    ...spotifyEnv(read),
    ...factoryPackageEnv(
      read ? read("FACTORY_READ_TOKEN") : readTokenFromEnvFile(),
    ),
  }),
  buildEnv: () => ({
    VITE_SPOTIFY_CLIENT_ID: "e2e-client",
    VITE_CLERK_PUBLISHABLE_KEY: "pk_test_e2e",
  }),
};
