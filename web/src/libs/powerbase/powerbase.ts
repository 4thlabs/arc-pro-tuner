import {
  CAR_COUNT,
  decodeSlot,
  decodeThrottle,
  decodeTrack,
  encodeProfile,
  isPoweredCommand,
  OPTIONAL_SERVICES,
  type SlotPass,
  type ThrottleState,
  type TrackState,
  UUID,
} from "./protocol.ts";

/** What a Powerbase tells its listeners. */
export type PowerbaseEvents = {
  throttle: ThrottleState;
  slot: SlotPass;
  track: TrackState;
  /** Something is missing or unreadable, the connection still works. */
  warning: string;
  disconnect: undefined;
  /** Debugging: every packet written (`tx`) or received (`rx`), raw. */
  raw: { dir: "tx" | "rx"; name: string; bytes: Uint8Array };
  /** Debugging: the characteristics the connection found, one line each. */
  gatt: string;
};

type Listener<T> = (detail: T) => void;

/** The connection to the powerbase, over Web Bluetooth. */
export class Powerbase {
  #device: BluetoothDevice | null = null;
  #command: BluetoothRemoteGATTCharacteristic | null = null;
  #profiles = new Map<number, BluetoothRemoteGATTCharacteristic>();
  #queue: Promise<unknown> = Promise.resolve();
  /** The Command write that waits in the queue: the calls made meanwhile are merged into it, and get its result. */
  #pendingCommand: Promise<unknown> | null = null;
  // Each set holds the listeners of its event type, as `on` and `#emit` type them.
  #listeners = new Map<keyof PowerbaseEvents, Set<Listener<never>>>();
  #onDisconnect = () => this.#emit("disconnect", undefined);

  /** Whether this browser has Web Bluetooth. */
  static get supported(): boolean {
    return typeof navigator !== "undefined" && Boolean(navigator.bluetooth);
  }

  get connected(): boolean {
    return Boolean(this.#device?.gatt?.connected);
  }

  /** Listens to an event; returns the function that stops listening. */
  on<K extends keyof PowerbaseEvents>(type: K, listener: Listener<PowerbaseEvents[K]>): () => void {
    let listeners = this.#listeners.get(type);
    if (!listeners) {
      listeners = new Set();
      this.#listeners.set(type, listeners);
    }
    const stored = listener as Listener<never>;
    listeners.add(stored);
    return () => listeners.delete(stored);
  }

  /** Asks the user to pick the powerbase, then connects. Returns its name and whether the track has power. */
  async connect(): Promise<{ name: string | undefined; powered: boolean }> {
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [UUID.service] }, { namePrefix: "Scalextric" }],
      optionalServices: OPTIONAL_SERVICES,
    });
    this.#device = device;
    device.removeEventListener("gattserverdisconnected", this.#onDisconnect);
    device.addEventListener("gattserverdisconnected", this.#onDisconnect);

    try {
      if (!device.gatt) throw new Error("La powerbase n'a pas de serveur GATT");
      await this.#initialize(await device.gatt.connect());
      return { name: device.name, powered: await this.#readPowered() };
    } catch (error) {
      // Never leave a half-initialized link open: close it so a retry starts clean.
      this.disconnect();
      throw error;
    }
  }

  disconnect() {
    if (this.connected) this.#device?.gatt?.disconnect();
    this.#command = null;
  }

  /**
   * Sends the Command packet. Calls made while a write is pending are merged: only the latest state is sent, so
   * dragging a slider does not flood the link.
   */
  sendCommand(getPacket: () => Uint8Array<ArrayBuffer>): Promise<unknown> {
    if (this.#pendingCommand) return this.#pendingCommand;
    const write = this.#enqueue(() => {
      this.#pendingCommand = null;
      if (!this.#command) throw new Error("Pas connecté");
      const packet = getPacket();
      this.#raw("tx", "Command", packet);
      return this.#command.writeValueWithResponse(packet);
    });
    this.#pendingCommand = write;
    return write;
  }

  sendProfile(carId: number, values: readonly number[]): Promise<unknown> {
    const characteristic = this.#profiles.get(carId);
    if (!characteristic) return Promise.reject(new Error(`Profil ${carId} indisponible`));
    return this.#enqueue(async () => {
      for (const packet of encodeProfile(values)) {
        this.#raw("tx", `Profile${carId}`, packet);
        await characteristic.writeValueWithResponse(packet);
      }
    });
  }

  async #initialize(server: BluetoothRemoteGATTServer) {
    const services = await server.getPrimaryServices();
    const characteristics = await this.#collectCharacteristics(services);
    if (this.#listening("gatt")) {
      for (const [uuid, characteristic] of characteristics) {
        const { read, write, writeWithoutResponse, notify, indicate } = characteristic.properties;
        const props = Object.entries({ read, write, writeWithoutResponse, notify, indicate })
          .filter(([, on]) => on)
          .map(([key]) => key)
          .join(",");
        this.#emit("gatt", `${characteristic.service.uuid} ${uuid} ${props}`);
      }
    }

    this.#profiles.clear();
    this.#command = characteristics.get(UUID.command) ?? null;
    if (!this.#command) throw new Error("Caractéristique Command (3B0A) introuvable");

    for (let carId = 1; carId <= CAR_COUNT; carId++) {
      const profile = characteristics.get(UUID.profile(carId));
      if (profile) this.#profiles.set(carId, profile);
    }
    if (this.#profiles.size < CAR_COUNT) {
      const found = services.map((s) => s.uuid.slice(4, 8)).join(", ");
      this.#emit("warning", `Profils introuvables (${this.#profiles.size}/6). Services vus : ${found}`);
    }

    await this.#subscribe(characteristics.get(UUID.throttle), "Throttle (3B09)", (view) =>
      this.#emit("throttle", decodeThrottle(view)),
    );
    await this.#subscribe(characteristics.get(UUID.slot), "Slot (3B0B), pas de chrono", (view) =>
      this.#emit("slot", decodeSlot(view)),
    );
    await this.#subscribe(characteristics.get(UUID.track), "Track (3B0C)", (view) =>
      this.#emit("track", decodeTrack(view)),
    );
    // Debugging: every other characteristic that can notify, so that the trace sees it.
    if (this.#listening("raw")) {
      const known = new Set([UUID.throttle, UUID.slot, UUID.track]);
      for (const [uuid, characteristic] of characteristics) {
        const { notify, indicate } = characteristic.properties;
        if (known.has(uuid) || !(notify || indicate)) continue;
        await this.#subscribe(characteristic, uuid.slice(4, 8), () => {});
      }
    }
  }

  /** Starts the notifications of a characteristic; a missing one is a warning, not a failure. */
  async #subscribe(
    characteristic: BluetoothRemoteGATTCharacteristic | undefined,
    name: string,
    onValue: (view: DataView) => void,
  ) {
    if (!characteristic) {
      this.#emit("warning", `Caractéristique ${name} introuvable`);
      return;
    }
    characteristic.addEventListener("characteristicvaluechanged", () => {
      const value = characteristic.value;
      if (!value) return;
      this.#raw("rx", name.split(" ")[0] ?? name, value);
      onValue(value);
    });
    try {
      await characteristic.startNotifications();
    } catch (error) {
      this.#emit("warning", `${name} : ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // GATT allows one operation at a time: every write goes through this queue.
  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task);
    this.#queue = run.catch(() => {});
    return run;
  }

  async #collectCharacteristics(services: BluetoothRemoteGATTService[]) {
    const map = new Map<string, BluetoothRemoteGATTCharacteristic>();
    for (const service of services) {
      try {
        for (const characteristic of await service.getCharacteristics()) {
          map.set(characteristic.uuid, characteristic);
        }
      } catch (error) {
        this.#emit("warning", `Service ${service.uuid} illisible : ${error instanceof Error ? error.message : error}`);
      }
    }
    return map;
  }

  async #readPowered(): Promise<boolean> {
    try {
      const value = await this.#command?.readValue();
      if (value) this.#raw("rx", "Command(read)", value);
      return value !== undefined && isPoweredCommand(value);
    } catch {
      return false;
    }
  }

  #listening(type: keyof PowerbaseEvents): boolean {
    return (this.#listeners.get(type)?.size ?? 0) > 0;
  }

  /** A packet for the trace, copied only when someone listens. */
  #raw(dir: "tx" | "rx", name: string, data: DataView | Uint8Array) {
    if (!this.#listening("raw")) return;
    const bytes = new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    this.#emit("raw", { dir, name, bytes });
  }

  #emit<K extends keyof PowerbaseEvents>(type: K, detail: PowerbaseEvents[K]) {
    for (const listener of this.#listeners.get(type) ?? []) {
      (listener as unknown as Listener<PowerbaseEvents[K]>)(detail);
    }
  }
}
