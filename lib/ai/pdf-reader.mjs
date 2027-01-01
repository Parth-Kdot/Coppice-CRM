// Reads one PDF's text in a thread of its own, started by lib/ai/pdf.ts, which can stop it at any
// moment. Plain JavaScript on purpose: the build bundles it as its own entry, and the tests have Node
// load it as it is. It is given no environment variables, so nothing a hostile file could do in here
// reaches a secret.
import { parentPort, workerData } from "node:worker_threads";
import { getDocumentProxy } from "unpdf";

// With it, PDF.js unpacks a whole stream natively before this thread can be stopped. Without it, it
// unpacks piece by piece as the text is read.
delete globalThis.DecompressionStream;

const { bytes, maxPages, maxText } = workerData;

// One page's text, the way unpdf's extractText writes it, but read as PDF.js produces it, so a page
// that unpacks to millions of characters is dropped as soon as it passes what is `left`.
async function pageText(page, left) {
  const reader = page.streamTextContent().getReader();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    for (const item of value.items) {
      if (item.str != null) text += item.str + (item.hasEOL ? "\n" : "");
    }
    if (text.length > left) {
      reader.cancel(new Error("Too much text")).catch(() => {});
      return null;
    }
  }
}

async function read() {
  const pdf = await getDocumentProxy(bytes);
  if (pdf.numPages > maxPages) return { kind: "pages", count: pdf.numPages };
  const pages = [];
  let left = maxText;
  for (let n = 1; n <= pdf.numPages; n++) {
    const text = await pageText(await pdf.getPage(n), left);
    if (text === null) return { kind: "text" };
    left -= text.length;
    pages.push(text);
  }
  return { kind: "read", pages };
}

parentPort.postMessage(await read().catch((error) => ({ kind: error?.name === "PasswordException" ? "password" : "unreadable" })));
