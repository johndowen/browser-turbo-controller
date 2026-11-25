import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { energyText, readEnergyUnit, saveEnergyUnit } from "./energySetting.js";
import { SummaryStrip } from "./RideReadouts.js";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

describe("energy setting", () => {
  it("a new Rider sees kilojoules and a returning Rider's choice is remembered", () => {
    const store = memory();
    expect(readEnergyUnit(store)).toBe("kj");
    saveEnergyUnit("both", store);
    expect(readEnergyUnit(store)).toBe("both");
    store.setItem("turbo-energy-unit", "junk");
    expect(readEnergyUnit(store)).toBe("kj");
  });

  it("the Ride summary shows kJ by default and labelled estimated calories when chosen", () => {
    const base = { averagePower: "200", load: "50", plannedLoad: "" };
    const kj = renderToStaticMarkup(<SummaryStrip {...base} workKj={500} />);
    expect(kj).toContain("500");
    expect(kj).not.toContain("kcal");
    const both = renderToStaticMarkup(
      <SummaryStrip {...base} workKj={500} energyUnit="both" />,
    );
    expect(both).toContain("500 / 543");
    expect(both).toContain("est.");
    const kcal = renderToStaticMarkup(
      <SummaryStrip {...base} workKj={500} energyUnit="kcal" />,
    );
    expect(kcal).toContain("543");
    expect(kcal).not.toContain(">kJ<");
  });

  it("the Work tile is a button naming the unit and that it changes", () => {
    const html = renderToStaticMarkup(
      <SummaryStrip
        averagePower="200"
        load="50"
        plannedLoad=""
        workKj={500}
        energyUnit="kcal"
        onCycleEnergy={() => {}}
      />,
    );
    expect(html).toContain("<button");
    expect(html).toContain("Work in kcal (est.). Activate to change the unit.");
  });

  it("editor and history text defaults to kJ", () => {
    expect(energyText(120.4)).toBe("120 kJ");
  });
});
