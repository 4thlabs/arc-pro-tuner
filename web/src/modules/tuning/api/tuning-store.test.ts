import { beforeEach, describe, expect, it } from "vitest";
import { buildProfile } from "#libs/powerbase";
import { TuningStore } from "#modules/tuning/api/tuning-store.ts";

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
    tuning.savePreset(1, "Soirée");
    tuning.applyPreset(2, "user:Soirée");

    expect(tuning.state.cars[1]?.curve).toBe(2);

    tuning.deletePreset("Soirée");

    expect(tuning.state.cars.map((car) => car.preset).slice(0, 2)).toEqual(["custom", "custom"]);
    expect(tuning.state.cars[1]?.curve).toBe(2);
  });

  it("saves the curve that was sent, and names the car after it only if its curve did not move since", () => {
    const tuning = new TuningStore(localStorage);
    const sent = tuning.profileOf(1);
    tuning.setCurve(1, "max", 40);
    tuning.savePreset(1, "Sec", sent);

    expect(tuning.state.presets.Sec?.max).toBe(100);
    expect(tuning.state.cars[0]).toMatchObject({ preset: "custom", max: 40 });
  });

  it("says when saving would replace another curve", () => {
    const tuning = new TuningStore(localStorage);
    tuning.savePreset(1, "A");

    expect(tuning.wouldReplace("A", 2)).toBe(false);
    tuning.setCurve(2, "max", 40);
    expect(tuning.wouldReplace("A", 2)).toBe(true);
  });

  it("keeps the cars in storage, and the profiles nowhere: they are the server's", () => {
    const tuning = new TuningStore(localStorage);
    tuning.setDrive(3, "paceSpeed", 45);
    tuning.savePreset(3, "Lent");

    const reloaded = new TuningStore(localStorage);
    expect(reloaded.state.cars[2]).toMatchObject({ paceSpeed: 45, preset: "user:Lent" });
    expect(reloaded.state.presets).toEqual({});
    expect(localStorage.getItem("arc-tuner/presets/v1")).toBeNull();
  });

  it("keeps a car's profile name until the server's profiles say it is gone", () => {
    const tuning = new TuningStore(localStorage);
    tuning.savePreset(1, "Lent");
    tuning.savePreset(2, "Vif");
    const profile = tuning.profileOf(1);

    const reloaded = new TuningStore(localStorage);
    reloaded.setPresets(profile ? { Lent: profile } : {});

    expect(reloaded.state.cars.slice(0, 2).map((car) => car.preset)).toEqual(["user:Lent", "custom"]);
  });

  it("reads, then forgets, the profiles the first page kept", () => {
    localStorage.setItem("arc-tuner/presets/v1", JSON.stringify({ Pluie: { max: 60 } }));
    const tuning = new TuningStore(localStorage);

    expect(tuning.legacyPresets().Pluie).toMatchObject({ max: 60 });
    tuning.forgetLegacyPresets();
    expect(tuning.legacyPresets()).toEqual({});
  });
});
