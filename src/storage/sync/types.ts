export interface SyncStatus {
  mode: 'local-only' | 'cloud-sync';
  state: 'idle' | 'saving' | 'saved' | 'syncing' | 'error';
  lastSavedAt: number | null;
  errorMessage: string | null;
}

export interface SyncPort {
  getMode(): 'local-only' | 'cloud-sync';
  pushPending(fileId: string): Promise<void>;
}

export class LocalOnlySyncAdapter implements SyncPort {
  getMode(): 'local-only' {
    return 'local-only';
  }

  async pushPending(_fileId: string): Promise<void> {
    // Local-only mode never uploads documents to external servers.
  }
}
