import { rememberedAccountId } from "./accountIdentity.js";
import { areaFor } from "./browserOwner.js";

export function riderKey(base: string): string {
  const id = rememberedAccountId();
  if (id === null) return base;
  const area = areaFor(id);
  return area === undefined ? base : `${base}@${area}`;
}
