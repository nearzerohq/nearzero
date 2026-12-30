import { afterEach, describe, expect, test } from "bun:test";
import { completeLogText, downloadLog, logDownloadFilename } from "../src/lib/download-log.ts";

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
const originalDocument = globalThis.document;
const originalWindow = globalThis.window;

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  globalThis.document = originalDocument;
  globalThis.window = originalWindow;
});

describe("plain-text log downloads", () => {
  test("names a deployment log after its service and creation time", () => {
    expect(logDownloadFilename("web", "2026-12-30T10:15:00.000Z")).toBe(
      "web-2026-12-30-10-15-00.log",
    );
  });

  test("keeps unicode letters and removes path separators", () => {
    expect(logDownloadFilename("../café / web", "2026-12-30T10:15:00Z")).toBe(
      "café-web-2026-12-30-10-15-00.log",
    );
  });

  test("uses safe fallbacks for empty names and invalid dates", () => {
    expect(logDownloadFilename(" / ", "not-a-date")).toBe("deployment-unknown-time.log");
  });

  test("uses the complete server log when the visible deployment log is truncated", async () => {
    let fetches = 0;
    const text = await completeLogText("last 500 lines", true, async () => {
      fetches += 1;
      return "all deployment lines";
    });
    expect(text).toBe("all deployment lines");
    expect(fetches).toBe(1);
  });

  test("keeps the live in-memory log when the visible deployment log is complete", async () => {
    let fetches = 0;
    const text = await completeLogText("all lines including live output", false, async () => {
      fetches += 1;
      return "unexpected refetch";
    });
    expect(text).toBe("all lines including live output");
    expect(fetches).toBe(0);
  });

  test("does not hide a failed full-log fetch behind a partial download", async () => {
    await expect(
      completeLogText("last 500 lines", true, async () => {
        throw new Error("full log unavailable");
      }),
    ).rejects.toThrow("full log unavailable");
  });

  test("writes readable plain text and revokes the temporary object URL", async () => {
    let savedBlob: Blob | undefined;
    let clicked = false;
    let removed = false;
    let appended = false;
    let timerCallback: (() => void) | undefined;
    let timerDelay = 0;

    const anchor = {
      href: "",
      download: "",
      click() {
        clicked = true;
      },
      remove() {
        removed = true;
      },
    } as unknown as HTMLAnchorElement;
    const fakeDocument = {
      createElement(tag: string) {
        expect(tag).toBe("a");
        return anchor;
      },
      body: {
        append(element: HTMLElement) {
          expect(element).toBe(anchor);
          appended = true;
        },
      },
    } as unknown as Document;
    const fakeWindow = {
      setTimeout(callback: () => void, delay: number) {
        timerCallback = callback;
        timerDelay = delay;
        return 1;
      },
    } as unknown as Window & typeof globalThis;

    globalThis.document = fakeDocument;
    globalThis.window = fakeWindow;
    URL.createObjectURL = ((blob: Blob) => {
      savedBlob = blob;
      return "blob:download-test";
    }) as typeof URL.createObjectURL;
    const revoked: string[] = [];
    URL.revokeObjectURL = ((url: string) => {
      revoked.push(url);
    }) as typeof URL.revokeObjectURL;

    downloadLog("\u001b[31mfailed\u001b[0m\r\nok", "web-2026-12-30-10-15-00.log");

    expect(appended).toBe(true);
    expect(clicked).toBe(true);
    expect(removed).toBe(true);
    expect(anchor.download).toBe("web-2026-12-30-10-15-00.log");
    expect(savedBlob?.type).toBe("text/plain;charset=utf-8");
    expect(await savedBlob?.text()).toBe("failed\nok");
    expect(timerDelay).toBe(10_000);
    expect(revoked).toEqual([]);
    timerCallback?.();
    expect(revoked).toEqual(["blob:download-test"]);
  });
});
