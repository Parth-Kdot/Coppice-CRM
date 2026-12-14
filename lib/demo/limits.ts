// Brakes on the public "Try the demo workspace" button, which writes rows, all tuned here. POST /try
// (app/try/route.ts) checks them in this order:
//   perNetworkPerHour: new copies one network address may start in an hour. A school's shared wifi
//     is one address, so this is the one a real visitor is most likely to meet.
//   sitewidePerMinute: new copies started in the last minute across every visitor.
//   sitewideLive: copies alive at once across every visitor (each lasts DEMO_TTL_MS).
// A visitor who already has a live copy is sent back to it and never counts against any of these.
// No imports, so the landing page's copy can quote the numbers.
export const DEMO_LIMITS = {
  perNetworkPerHour: 5,
  networkWindowMs: 60 * 60 * 1000,
  sitewidePerMinute: 60,
  sitewideLive: 300,
} as const;
