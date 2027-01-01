// The workspace this browser tab last had open (sessionStorage), written by the shell. Only the 404
// page reads it (components/lost-access.tsx).
const KEY = "lg-open-workspace";

export function rememberWorkspace(workspaceId: string): void {
  try {
    window.sessionStorage.setItem(KEY, workspaceId);
  } catch {
    // Storage blocked: the 404 page keeps its general wording.
  }
}

export function openedWorkspace(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
