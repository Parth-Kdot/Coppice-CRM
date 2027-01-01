// Sentences about AI's state that both server code and client components show, kept free of
// server imports so a client component can use them.
export const AI_OFF_MESSAGE = "AI is turned off for this workspace. An owner can turn it on in Settings.";
// When the server has no AI key at all, whatever the workspace's switch says. No link: nobody in the
// workspace can fix it.
export const AI_UNAVAILABLE_MESSAGE = "AI isn't working on Coppice right now. Everything else works as usual.";
// The owner's version: they can switch it on themselves, so it says where.
export const AI_OFF_OWNER_MESSAGE = "AI is turned off for this workspace. Turn AI on in Settings.";
// The workspace's credits are gone. The same sentence on the server's refusal and on the page that
// shows it before a click; the page links Settings (components/ledger/ai-refusal.tsx).
export const RAISE_LIMIT = "An owner can raise the limit in Settings.";
export const creditsUsedUp = (used: number, limit: number) => `AI credits are used up for now (${used} of ${limit} in the last 30 days). ${RAISE_LIMIT}`;
