import { afterEach, describe, expect, it, vi } from "vitest";
import { Powerbase } from "./powerbase.ts";
import { UUID } from "./protocol.ts";

/** A powerbase over a fake Web Bluetooth, with its Command alone: each write waits until the test settles it. */
function fakeBluetooth() {
  const writes: { packet: number[]; resolve: () => void; reject: (error: Error) => void }[] = [];
  const command = {
    uuid: UUID.command,
    service: { uuid: UUID.service },
    properties: {},
    readValue: async () => new DataView(new ArrayBuffer(20)),
    writeValueWithResponse: (packet: Uint8Array) =>
      new Promise<void>((resolve, reject) => writes.push({ packet: [...packet], resolve, reject })),
  };
  const service = { uuid: UUID.service, getCharacteristics: async () => [command] };
  const device = {
    name: "Scalextric ARC",
    gatt: { connected: true, connect: async () => ({ getPrimaryServices: async () => [service] }) },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  vi.stubGlobal("navigator", { bluetooth: { requestDevice: async () => device } });
  return { writes };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));

afterEach(() => vi.unstubAllGlobals());

describe("Powerbase.sendCommand", () => {
  it("merges the calls made while a write waits, which all get its result, a failure included", async () => {
    const { writes } = fakeBluetooth();
    const powerbase = new Powerbase();
    await powerbase.connect();

    // The packet is read when the write starts, as the page's Command is: the latest state goes.
    let state = [3];
    const packet = () => new Uint8Array(state);
    // The first write is under way: the next two wait behind it, merged into one.
    const first = powerbase.sendCommand(packet);
    await settle();
    state = [0];
    const second = powerbase.sendCommand(packet);
    state = [3, 0];
    const third = powerbase.sendCommand(packet);
    writes[0]?.resolve();
    await first;
    await settle();

    expect(writes.map((write) => write.packet)).toEqual([[3], [3, 0]]);
    writes[1]?.reject(new Error("GATT"));
    await expect(second).rejects.toThrow("GATT");
    await expect(third).rejects.toThrow("GATT");
  });
});
