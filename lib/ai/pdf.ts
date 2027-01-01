import { Worker } from "node:worker_threads";
import { PDF_MAX_PAGES } from "@/lib/ai/pdf-limits";
import type { ActionResult } from "@/lib/validation";

// Reads the text of an uploaded PDF page by page (unpdf: PDF.js with no native parts).
// The text is what the AI is shown, and what its quotes are checked against later.
//
// A small PDF can unpack to gigabytes, and PDF.js never pauses while it works, so reading one on the
// request's own thread would freeze every other request on the server and no timer could stop it.
// Each file is read in a thread of its own (lib/ai/pdf-reader.mjs), which is ended when it takes too
// long or too much memory. One file is read at a time; the next waits its turn.

const READ_TIMEOUT_MS = 20_000;
// About 100 dense pages. A 40-page packet has well under half of this.
const MAX_TEXT = 400_000;
// The thread's own heap, and how far the whole process may grow while it runs: unpacked streams
// live outside the heap, so only the process's size shows them.
const MAX_HEAP_MB = 256;
const MAX_GROWTH_BYTES = 300 * 1024 * 1024;
const MEMORY_CHECK_MS = 20;

type Reading =
  | { kind: "read"; pages: string[] }
  | { kind: "pages"; count: number }
  | { kind: "text" | "password" | "unreadable" | "timeout" };

function readInThread(bytes: Uint8Array, timeoutMs: number): Promise<Reading> {
  return new Promise((resolve) => {
    // The build finds the thread's file through exactly this form of new Worker(new URL(...)).
    const worker = new Worker(new URL("./pdf-reader.mjs", import.meta.url), {
      workerData: { bytes, maxPages: PDF_MAX_PAGES, maxText: MAX_TEXT },
      resourceLimits: { maxOldGenerationSizeMb: MAX_HEAP_MB },
      env: {},
      execArgv: [],
      // PDF.js warns about odd files on the console; those warnings say nothing useful in the logs.
      stdout: true,
      stderr: true,
    });
    const startedAt = process.memoryUsage.rss();
    const finish = (reading: Reading) => {
      clearTimeout(timer);
      clearInterval(memory);
      // Resolves only once the thread is gone, so the next file never runs beside it.
      void worker.terminate().finally(() => resolve(reading));
    };
    const timer = setTimeout(() => finish({ kind: "timeout" }), timeoutMs);
    const memory = setInterval(() => {
      if (process.memoryUsage.rss() - startedAt > MAX_GROWTH_BYTES) finish({ kind: "text" });
    }, MEMORY_CHECK_MS);
    worker.once("message", finish);
    worker.once("error", (error: Error & { code?: string }) => {
      if (error.code === "ERR_WORKER_OUT_OF_MEMORY") return finish({ kind: "text" });
      // Anything else is the thread itself failing (a file missing from the build, say), not the PDF.
      console.error("The PDF reader failed", error);
      finish({ kind: "unreadable" });
    });
  });
}

let queue: Promise<unknown> = Promise.resolve();
function readInTurn(bytes: Uint8Array, timeoutMs: number): Promise<Reading> {
  const reading = queue.then(() => readInThread(bytes, timeoutMs));
  queue = reading;
  return reading;
}

export async function readPdfPages(bytes: Uint8Array, { timeoutMs = READ_TIMEOUT_MS } = {}): Promise<ActionResult<string[]>> {
  const reading = await readInTurn(bytes, timeoutMs);
  switch (reading.kind) {
    case "timeout":
      return { ok: false, error: "That PDF took too long to read. Try a smaller file." };
    case "text":
      return { ok: false, error: "That PDF holds too much to read. Export just the sponsorship pages and try again." };
    case "password":
      return { ok: false, error: "That PDF is password-protected. Upload a copy without a password." };
    case "unreadable":
      return { ok: false, error: "That file couldn't be read as a PDF." };
    case "pages":
      return { ok: false, error: `That PDF has ${reading.count} pages; the limit is ${PDF_MAX_PAGES}.` };
  }
  // Scans have no text layer. A photo cover page is fine; mostly-image PDFs are not.
  const withText = reading.pages.filter((page) => page.trim().length >= 20).length;
  if (withText === 0 || withText < reading.pages.length / 2) {
    return { ok: false, error: "This PDF has little or no text to read. Export it as a text PDF (not a scan), or run OCR first." };
  }
  return { ok: true, data: reading.pages };
}
