import { describe, expect, it } from "vitest";
import { saveFile } from "#modules/backup/helpers/save-file.ts";

const file = () => new File(["{}"], "arc-tuner-2026-12-20.json", { type: "application/json" });

/** A navigator that can share files, and records what it shared; `answer` is what its share does. */
function fakeNavigator(answer: () => Promise<void> = async () => undefined) {
  const shared: File[] = [];
  return {
    shared,
    navigator: {
      canShare: () => true,
      share: async (data?: ShareData) => {
        shared.push(...(data?.files ?? []));
        return answer();
      },
    },
  };
}

describe("saveFile", () => {
  it("opens the share menu on a phone", async () => {
    const { navigator, shared } = fakeNavigator();

    expect(await saveFile(file(), { navigator, touch: true })).toBe("saved");
    expect(shared.map((f) => f.name)).toEqual(["arc-tuner-2026-12-20.json"]);
  });

  it("is cancelled when the user closes the share menu", async () => {
    const { navigator } = fakeNavigator(() => Promise.reject(new DOMException("closed", "AbortError")));

    expect(await saveFile(file(), { navigator, touch: true })).toBe("cancelled");
  });

  it("downloads the file when the browser refuses to share it", async () => {
    const { navigator } = fakeNavigator(() => Promise.reject(new DOMException("no gesture", "NotAllowedError")));
    const link = document.createElement("a");
    const clicked: string[] = [];
    link.addEventListener("click", () => clicked.push(link.download));
    const page = { createElement: () => link } as unknown as Document; // the one method saveFile calls

    expect(await saveFile(file(), { navigator, document: page, touch: true })).toBe("saved");
    expect(clicked).toEqual(["arc-tuner-2026-12-20.json"]);
  });

  it("downloads the file on a computer, even if it could share it", async () => {
    const { navigator, shared } = fakeNavigator();
    // The link the download goes through is never put in the page: it is listened to directly.
    const link = document.createElement("a");
    const clicked: string[] = [];
    link.addEventListener("click", () => clicked.push(link.download));
    const page = { createElement: () => link } as unknown as Document; // the one method saveFile calls

    expect(await saveFile(file(), { navigator, document: page, touch: false })).toBe("saved");
    expect(shared).toEqual([]);
    expect(clicked).toEqual(["arc-tuner-2026-12-20.json"]);
  });
});
