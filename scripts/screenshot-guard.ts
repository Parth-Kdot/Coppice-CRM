// The screenshot script signs in as the made-up demo people and opens pages in a headless Chrome,
// so it must only ever open a server on this machine. This is the one check it runs on every
// address it is about to open. The file imports nothing, so the check runs before the database
// client or Chrome is loaded (the same pattern as prisma/seed-guard.ts).

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// Returns the parsed address when it is http or https on localhost, 127.0.0.1 or ::1 with no
// username or password. Anything else throws: a hosted site, a "localhost.example.com" look-alike,
// a file: or javascript: address, an empty string or a malformed one. The message names only the
// host, never the whole address, so a token in a query string is not printed.
export function assertLocalBase(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Refusing to take screenshots: the server address is missing or is not a valid URL.");
  }
  const local =
    (url.protocol === "http:" || url.protocol === "https:") &&
    LOCAL_HOSTS.includes(url.hostname) &&
    url.username === "" &&
    url.password === "";
  if (!local) {
    throw new Error(`Refusing to take screenshots of ${url.hostname || url.protocol}; this script only opens a local server.`);
  }
  return url;
}
