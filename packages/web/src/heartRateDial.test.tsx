import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { heartRateScale } from "./dial.js";
import { PowerDial } from "./RideReadouts.js";

const scaleText = (html: string) =>
  [...html.matchAll(/ride-dial-scale ride-dial-scale--\w+">(\d+)</g)].map(
    (m) => m[1],
  );

describe("dial scale ends", () => {
  it("returning Rider with a Threshold Heart Rate sees the ends of the heart-rate scale in bpm during a Heart-rate Step", () => {
    const html = renderToStaticMarkup(
      <PowerDial
        power={150}
        target={null}
        finished={false}
        zone={null}
        heartRate={{ bpm: 138, target: 140, scale: heartRateScale(150, 140) }}
      />,
    );
    expect(scaleText(html)).toEqual(["60", "165"]);
  });

  it("new Rider with no Threshold Heart Rate sees the ends from 40 bpm below to 40 bpm above the target", () => {
    const html = renderToStaticMarkup(
      <PowerDial
        power={150}
        target={null}
        finished={false}
        zone={null}
        heartRate={{ bpm: 138, target: 140, scale: heartRateScale(null, 140) }}
      />,
    );
    expect(scaleText(html)).toEqual(["100", "180"]);
  });

  it("keeps the power scale during a power Step", () => {
    const html = renderToStaticMarkup(
      <PowerDial power={150} target={160} finished={false} zone={null} />,
    );
    expect(scaleText(html)).toEqual(["0", "350"]);
  });
});
