/** How long a downloaded file's URL is kept: the browser has read it by then. */
const REVOKE_AFTER_MS = 60_000;

/** What the user did with a file the page offered. */
export type SaveResult = "saved" | "cancelled";

type SaveEnvironment = {
  navigator?: Pick<Navigator, "canShare" | "share"> | undefined;
  document?: Document | undefined;
  /** Whether the main pointer is a finger: a phone or a tablet. */
  touch?: boolean;
};

/**
 * Offers `file` to the user: on a phone or a tablet, the share menu (to Drive, e-mail, Files…); elsewhere, a download.
 * A share the user closes is `cancelled`; a share the browser refuses falls back to a download. A download cannot tell
 * whether the user kept the file, so it is `saved`.
 */
export async function saveFile(
  file: File,
  {
    navigator = globalThis.navigator,
    document = globalThis.document,
    touch = globalThis.matchMedia?.("(pointer: coarse)").matches ?? false,
  }: SaveEnvironment = {},
): Promise<SaveResult> {
  // On a computer, Chrome can share files too, but a download is what the user expects there.
  if (touch && navigator?.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return "saved";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Safari refuses to share once the click is too far behind (reading the data takes a moment): download instead.
      if (!(error instanceof DOMException && error.name === "NotAllowedError")) throw error;
    }
  }
  if (!document) throw new Error("no page to download the file from");
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement("a"), { href: url, download: file.name });
  link.click();
  // Not at once: Safari reads the file after the click, and would find it gone.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
  return "saved";
}
