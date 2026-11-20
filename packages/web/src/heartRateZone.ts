import { heartRateZoneOfBpm, ZONES } from "@turbo/core";

export function heartRateDialZone(
  bpm: number | null,
  thresholdHeartRate: number | null,
): { id: string; name: string; colour: string } | null {
  if (bpm === null) return null;
  const zone = heartRateZoneOfBpm(bpm, thresholdHeartRate);
  const colours = zone === null ? undefined : ZONES[zone - 1];
  if (zone === null || !colours) return null;
  return { id: `Z${zone}`, name: "HR", colour: colours.colour };
}
