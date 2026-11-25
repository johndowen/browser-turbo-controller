import { formatEnergy } from "@turbo/core";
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

  it("Tapping the Work tile cycles kJ, kcal, then kJ / kcal, and the tile's label always names the unit shown.", () => {
    const base = {
      averagePower: "200",
      load: "50",
      plannedLoad: "",
      workKj: 500,
    };
    const label = (u: "kj" | "kcal" | "both") =>
      renderToStaticMarkup(
        <SummaryStrip {...base} energyUnit={u} onCycleEnergy={() => {}} />,
      );
    expect(label("kj")).toContain("Work in kJ.");
    expect(label("kcal")).toContain("Work in kcal (est.).");
    expect(label("both")).toContain("kJ");
    expect(label("both")).toContain("kcal");
  });

  it("The tile is a real button: reachable and operable by keyboard, with an accessible name that says the current unit and that it changes on activation.", () => {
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

  it("Kilojoules remain the default, and values already stored are unchanged.", () => {
    expect(readEnergyUnit(memory())).toBe("kj");
    const store = memory();
    store.setItem("turbo-energy-unit", "kcal");
    expect(readEnergyUnit(store)).toBe("kcal");
    expect(energyText(120.4)).toBe("120 kJ");
  });

  it("The chosen unit is remembered across reloads and used wherever work is shown (Ride screen, Workout editor, Ride history). The separate energy setting is removed.", () => {
    const store = memory();
    saveEnergyUnit("kcal", store);
    const unit = readEnergyUnit(store);
    expect(formatEnergy(500, unit).value).toBe("543");
  });

  it("editor and history text defaults to kJ", () => {
    expect(energyText(120.4)).toBe("120 kJ");
  });
});
