export interface ActiveTextDraftBridge {
  getDraft: () => string;
  setDraft: (next: string) => void;
}

let activeBridge: ActiveTextDraftBridge | null = null;

export function registerActiveTextDraftBridge(bridge: ActiveTextDraftBridge | null): void {
  activeBridge = bridge;
}

export function getActiveTextDraftBridge(): ActiveTextDraftBridge | null {
  return activeBridge;
}
