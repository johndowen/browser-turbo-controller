import { type ServerAdapter, ServerNotFoundError } from "./dataEngine.js";
import type { RideServer, RideUpload } from "./rideSync.js";

export const rideServerAdapter = (
  server: RideServer,
): ServerAdapter<RideUpload> => ({
  async pull() {
    const pulled: RideUpload[] = [];
    for (const info of await server.list()) {
      const lines = await server.download(info.id);
      if (lines) pulled.push({ ...info, lines });
    }
    return pulled;
  },
  async push(_kind, rides) {
    for (const ride of rides) await server.upload(ride);
  },
  async delete(_kind, id) {
    const known = await server.list();
    if (!known.some((r) => r.id === id)) throw new ServerNotFoundError(id);
    await server.remove(id);
  },
});
