import { plainLog } from "./log-text.ts";

/** Build a portable filename from a service name and the time its deploy was created. */
export function logDownloadFilename(
  serviceName: string,
  createdAt: string | Date = new Date(),
): string {
  const date = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const stamp = Number.isNaN(date.getTime())
    ? "unknown-time"
    : date.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const name = serviceName
    .normalize("NFKC")
    .trim()
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/^[._-]+|[._-]+$/g, "");

  return (name || "deployment") + "-" + stamp + ".log";
}

/** Return the complete log, fetching its full form only when the visible view is truncated. */
export async function completeLogText(
  visibleText: string,
  truncated: boolean,
  fetchAll: () => Promise<string>,
): Promise<string> {
  return truncated ? fetchAll() : visibleText;
}

/** Save a readable, colour-code-free log as a UTF-8 plain-text file. */
export function downloadLog(text: string, filename: string): void {
  const safeFilename = Array.from(filename.normalize("NFKC"))
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 || '\\/:*?"<>|'.includes(character)
        ? "-"
        : character;
    })
    .join("")
    .replace(/^\.+/, "")
    .trim();
  const name = safeFilename.toLowerCase().endsWith(".log")
    ? safeFilename
    : (safeFilename || "log") + ".log";
  const blob = new Blob([plainLog(text)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
