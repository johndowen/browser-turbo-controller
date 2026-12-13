import type { DeviceStore, RideUpload } from "@turbo/core";
import { createContext } from "react";

export const DeviceStoreContext = createContext<DeviceStore<RideUpload> | null>(
  null,
);
