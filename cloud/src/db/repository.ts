import type { SyncSnapshot } from "../services/sync-merge.js";

export interface SnapshotMeta {
  rev: number;
  etag: string;
  updatedAt: number;
  deviceName: string;
}

export interface StoredSnapshot extends SnapshotMeta {
  snapshot: SyncSnapshot | null;
}

export interface DeltaWordRecord {
  key: string;
  rev: number;
  updatedAt: number;
  deleted?: boolean;
  data: Record<string, unknown>;
}

export interface TalkRepository {
  readonly kind: "firestore" | "file" | "memory";
  getSnapshotMeta(uid: string): Promise<SnapshotMeta>;
  getSnapshot(uid: string): Promise<StoredSnapshot>;
  putSnapshot(uid: string, snapshot: SyncSnapshot, deviceName?: string): Promise<SnapshotMeta>;
  upsertWords(uid: string, words: Array<{ key: string; deleted?: boolean; updatedAt?: number; data: Record<string, unknown> }>): Promise<{ rev: number; count: number }>;
  getWordsSince(uid: string, sinceRev: number, limit?: number): Promise<{ rev: number; items: DeltaWordRecord[] }>;
}
