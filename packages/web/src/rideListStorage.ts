import { rideListCacheOn } from "@turbo/core";

export const rideListCache = rideListCacheOn({
  getItem: (key) => globalThis.localStorage?.getItem(key) ?? null,
  setItem: (key, value) => globalThis.localStorage?.setItem(key, value),
});
