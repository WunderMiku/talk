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

export interface StoredVaultProfile {
  id: string;
  name: string;
  provider: "openai" | "anthropic" | "google";
  baseUrl: string;
  model: string;
  encryptedApiKey: string;
  keyMask: string;
  enableThinking: boolean;
  thinkingBudget: number;
  updatedAt: number;
}

export interface PublicVaultProfile {
  id: string;
  name: string;
  provider: "openai" | "anthropic" | "google";
  baseUrl: string;
  model: string;
  keyMask: string;
  hasKey: boolean;
  enableThinking: boolean;
  thinkingBudget: number;
  updatedAt: number;
}

export function toPublicVaultProfile(p: StoredVaultProfile): PublicVaultProfile {
  return {
    id: p.id,
    name: p.name,
    provider: p.provider,
    baseUrl: p.baseUrl,
    model: p.model,
    keyMask: p.keyMask,
    hasKey: Boolean(p.encryptedApiKey),
    enableThinking: p.enableThinking,
    thinkingBudget: p.thinkingBudget,
    updatedAt: p.updatedAt
  };
}

export interface StoredSession {
  tokenHash: string;
  uid: string;
  email: string;
  name: string;
  createdAt: number;
  expiresAt: number;
  lastUsedAt: number;
}

export interface StoredOAuthToken {
  uid: string;
  email: string;
  encryptedRefreshToken: string;
  scopes: string;
  updatedAt: number;
}

export interface TalkRepository {
  readonly kind: "d1" | "file" | "memory";
  getSnapshotMeta(uid: string): Promise<SnapshotMeta>;
  getSnapshot(uid: string): Promise<StoredSnapshot>;
  putSnapshot(uid: string, snapshot: SyncSnapshot, deviceName?: string): Promise<SnapshotMeta>;
  upsertWords(uid: string, words: Array<{ key: string; deleted?: boolean; updatedAt?: number; data: Record<string, unknown> }>): Promise<{ rev: number; count: number }>;
  getWordsSince(uid: string, sinceRev: number, limit?: number): Promise<{ rev: number; items: DeltaWordRecord[] }>;
  listVaultProfiles(uid: string): Promise<StoredVaultProfile[]>;
  getVaultProfile(uid: string, id: string): Promise<StoredVaultProfile | null>;
  upsertVaultProfile(uid: string, profile: StoredVaultProfile): Promise<StoredVaultProfile>;
  deleteVaultProfile(uid: string, id: string): Promise<boolean>;
  createSession(session: StoredSession): Promise<void>;
  getSession(tokenHash: string): Promise<StoredSession | null>;
  touchSession(tokenHash: string, lastUsedAt: number, expiresAt: number): Promise<void>;
  deleteSession(tokenHash: string): Promise<boolean>;
  deleteUserSessions(uid: string): Promise<number>;
  getOAuthToken(uid: string): Promise<StoredOAuthToken | null>;
  upsertOAuthToken(token: StoredOAuthToken): Promise<void>;
  deleteOAuthToken(uid: string): Promise<boolean>;
}
