// The request header that carries the page's own path and query. proxy.ts sets it on every page
// request, so a signed-out visitor can be sent back to that page after signing in. It lives in its
// own file so proxy.ts can use the name without importing the database or auth code.
export const REQUEST_PATH_HEADER = "x-coppice-path";
