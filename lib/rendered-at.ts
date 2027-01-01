// This server's clock when a page was made, for components/ledger/freshness.tsx to tell how old a copy
// is. Only the age of a copy is read from it; claims and due dates use the database clock (dbNow).
export const renderedAt = () => Date.now();
