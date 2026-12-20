import { beforeEach, describe, expect, it } from "vitest";
import { buildProfile } from "#libs/powerbase";
import { TuningStore } from "#modules/tuning/api/tuning-store.ts";
import { presetProfile } from "#modules/tuning/helpers/car-settings.ts";

beforeEach(() => localStorage.clear());

describe("TuningStore", () => {
  it("reads the settings the first page kept", () => {
    const cars = Array.from({ length: 6 }, (_, i) => ({ power: 50 + i, brake: 10, preset: "soft" }));
    localStorage.setItem("arc-tuner/settings/v1", JSON.stringify({ cars }));

    const tuning = new TuningStore(localStorage);

    expect(tuning.state.cars[2]).toMatchObject({ power: 52, brake: 10, paceSpeed: 30, preset: "soft" });
  });

  it("builds the curve again and marks it custom when a setting moves", () => {
    const tuning = new TuningStore(localStorage);
    tuning.setCurve(1, "max", 50);

    const car = tuning.state.cars[0];
    expect(car?.preset).toBe("custom");
    expect(car?.values).toEqual(buildProfile({ deadzone: 0, start: 0, max: 50, curve: 1 }));
  });

  it("keeps the curve of a deleted profile on the cars that used it, as custom", () => {
    const tuning = new TuningStore(localStorage);
    tuning.setCurve(1, "curve", 2);
    tuning.savePreset(1, "Evening");
    tuning.applyPreset(2, "user:Evening");

    expect(tuning.state.cars[1]?.curve).toBe(2);

    tuning.deletePreset("Evening");

    expect(tuning.state.cars.map((car) => car.preset).slice(0, 2)).toEqual(["custom", "custom"]);
    expect(tuning.state.cars[1]?.curve).toBe(2);
  });

  it("says when saving would replace another curve", () => {
    const tuning = new TuningStore(localStorage);
    tuning.savePreset(1, "A");

    expect(tuning.wouldReplace("A", 2)).toBe(false);
    tuning.setCurve(2, "max", 40);
    expect(tuning.wouldReplace("A", 2)).toBe(true);
  });

  it("keeps the cars and the profiles in storage", () => {
    const tuning = new TuningStore(localStorage);
    tuning.setDrive(3, "paceSpeed", 45);
    tuning.savePreset(3, "Slow");

    const reloaded = new TuningStore(localStorage);
    expect(reloaded.state.cars[2]).toMatchObject({ paceSpeed: 45, preset: "user:Slow" });
    expect(Object.keys(reloaded.state.presets)).toEqual(["Slow"]);
  });

  it("keeps the profiles another tab saved, and takes them when it says so", () => {
    const one = new TuningStore(localStorage);
    const two = new TuningStore(localStorage);
    one.savePreset(1, "Rain");
    two.setDrive(2, "power", 80);
    two.savePreset(3, "Dry");
    two.importData({ presets: {}, cars: null });

    expect(Object.keys(new TuningStore(localStorage).state.presets).sort()).toEqual(["Dry", "Rain"]);
    expect(Object.keys(one.state.presets)).toEqual(["Rain"]);
    one.storageChanged("arc-tuner/presets/v1");
    expect(Object.keys(one.state.presets).sort()).toEqual(["Dry", "Rain"]);

    two.deletePreset("Rain");
    one.storageChanged("arc-tuner/presets/v1");
    expect(Object.keys(one.state.presets)).toEqual(["Dry"]);
    expect(one.state.cars[0]?.preset).toBe("custom");
  });

  it("writes none of its cars when it takes the profiles of another tab", () => {
    const one = new TuningStore(localStorage);
    const two = new TuningStore(localStorage);
    one.setDrive(1, "power", 40);
    one.savePreset(2, "Rain");
    two.storageChanged("arc-tuner/presets/v1");

    expect(new TuningStore(localStorage).state.cars[0]?.power).toBe(40);
  });

  it("reads the profiles the first page kept, under the same key", () => {
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Rain: { max: 60 } }));
    localStorage.setItem("arc-tuner/settings/v1", JSON.stringify({ cars: [{ preset: "user:Rain" }, { preset: "user:Fast" }, {}, {}, {}, {}] }));
    const tuning = new TuningStore(localStorage);

    expect(tuning.state.presets.Rain).toMatchObject({ max: 60 });
    // A car whose profile is gone keeps its curve, as `custom`.
    expect(tuning.state.cars.slice(0, 2).map((car) => car.preset)).toEqual(["user:Rain", "custom"]);
  });

  it("takes only the file's profiles on a replacing import", () => {
    const tuning = new TuningStore(localStorage);
    tuning.savePreset(1, "Dry");
    tuning.applyPreset(2, "user:Dry");

    tuning.importData({ presets: { Rain: tuning.state.presets.Dry ?? presetProfile("soft") }, cars: null }, "replace");

    expect(Object.keys(tuning.state.presets)).toEqual(["Rain"]);
    expect(Object.keys(new TuningStore(localStorage).state.presets)).toEqual(["Rain"]);
    expect(tuning.state.cars[1]?.preset).toBe("custom");
  });

  it("has data once a profile is saved or a car tuned", () => {
    expect(new TuningStore(localStorage).hasData()).toBe(false);

    const tuned = new TuningStore(localStorage);
    tuned.setDrive(1, "power", 80);
    expect(tuned.hasData()).toBe(true);

    localStorage.clear();
    const saved = new TuningStore(localStorage);
    saved.savePreset(1, "Rain");
    expect(saved.hasData()).toBe(true);
  });
});
