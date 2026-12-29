import { computeWeakEtag, SYNC_SCHEMA_VERSION, type SyncSnapshot } from "../services/sync-merge.js";
import type {
  DeltaWordRecord,
  SnapshotMeta,
  StoredOAuthToken,
  StoredSession,
  StoredSnapshot,
  StoredVaultProfile,
  TalkRepository
} from "./repository.js";

const MAX_CHUNK_BYTES = 450 * 1024; // comfortably below D1's 2 MB string/row limit
const encoder = new TextEncoder();

/**
 * Minimal structural subset of Cloudflare's D1Database binding.
 * Zero external @cloudflare/workers-types dependency needed; also directly testable with node:sqlite.
 */
export interface D1MetaLike {
  changes?: number;
}

export interface D1ResultLike<T = Record<string, unknown>> {
  results?: T[];
  success?: boolean;
  meta?: D1MetaLike;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1ResultLike<T>>;
  run(): Promise<D1ResultLike>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]): Promise<Array<D1ResultLike<T>>>;
}

function utf8Bytes(str: string): number {
  return encoder.encode(str).byteLength;
}

function splitIntoChunks<T>(items: T[], maxBytes = MAX_CHUNK_BYTES): T[][] {
  if (!items.length) return [];
  const chunks: T[][] = [];
  let current: T[] = [];
  let bytes = 2;
  for (const item of items) {
    const size = utf8Bytes(JSON.stringify(item)) + 1;
    if (current.length > 0 && bytes + size > maxBytes) {
      chunks.push(current);
      current = [];
      bytes = 2;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

function mapVaultRow(row: Record<string, unknown>): StoredVaultProfile {
  const provider = row.provider === "anthropic" || row.provider === "google" ? row.provider : "openai";
  return {
    id: String(row.id || ""),
    name: String(row.name || row.id || ""),
    provider,
    baseUrl: String(row.base_url || ""),
    model: String(row.model || ""),
    encryptedApiKey: String(row.encrypted_api_key || ""),
    keyMask: String(row.key_mask || ""),
    enableThinking: Boolean(row.enable_thinking),
    thinkingBudget: Number(row.thinking_budget) || 0,
    updatedAt: Number(row.updated_at) || 0
  };
}

/**
 * Cloudflare D1 (serverless SQLite) repository engineered for the cardless Workers Free tier:
 * - Full snapshots are sharded into ~450 KB rows in `sync_chunks` (below D1's 2 MB row cap).
 * - Metadata / ETag 304 checks read strictly 1 row by primary key (`spaces.uid`).
 * - Incremental Android/Web word deltas query the composite `(uid, rev)` index.
 * - Encrypted API key profiles live in `vault_profiles` keyed by `(uid, id)`.
 */
export class D1Repository implements TalkRepository {
  readonly kind = "d1" as const;

  constructor(private readonly db: D1DatabaseLike) {}

  async getSnapshotMeta(uid: string): Promise<SnapshotMeta> {
    const row = await this.db
      .prepare("SELECT rev, etag, updated_at, device_name FROM spaces WHERE uid = ?")
      .bind(uid)
      .first<Record<string, unknown>>();
    if (!row) {
      return { rev: 0, etag: computeWeakEtag({ empty: true, rev: 0 }), updatedAt: 0, deviceName: "" };
    }
    const rev = Number(row.rev) || 0;
    return {
      rev,
      etag: String(row.etag || computeWeakEtag({ empty: true, rev })),
      updatedAt: Number(row.updated_at) || 0,
      deviceName: String(row.device_name || "")
    };
  }

  async getSnapshot(uid: string): Promise<StoredSnapshot> {
    const meta = await this.getSnapshotMeta(uid);
    const res = await this.db
      .prepare("SELECT chunk_id, json FROM sync_chunks WHERE uid = ?")
      .bind(uid)
      .all<Record<string, unknown>>();
    const rows = res.results || [];
    if (!rows.length) {
      return { ...meta, snapshot: null };
    }

    let wordbooks: SyncSnapshot["wordbooks"];
    let reader: SyncSnapshot["reader"];
    const wordCacheParts: Array<{ idx: number; items: unknown[] }> = [];
    const sentenceCacheParts: Array<{ idx: number; items: unknown[] }> = [];

    for (const row of rows) {
      const id = String(row.chunk_id || "");
      const json = typeof row.json === "string" ? row.json : "";
      if (!json) continue;
      if (id === "wordbooks") {
        wordbooks = JSON.parse(json);
      } else if (id === "readerDocs") {
        reader = JSON.parse(json);
      } else if (id.startsWith("wordCache_")) {
        wordCacheParts.push({ idx: Number(id.slice(10)) || 0, items: JSON.parse(json) });
      } else if (id.startsWith("sentenceCache_")) {
        sentenceCacheParts.push({ idx: Number(id.slice(14)) || 0, items: JSON.parse(json) });
      }
    }

    wordCacheParts.sort((a, b) => a.idx - b.idx);
    sentenceCacheParts.sort((a, b) => a.idx - b.idx);

    const snapshot: SyncSnapshot = {
      version: SYNC_SCHEMA_VERSION,
      updatedAt: meta.updatedAt,
      deviceName: meta.deviceName,
      wordbooks,
      wordCache: wordCacheParts.flatMap((p) => p.items) as SyncSnapshot["wordCache"],
      sentenceCache: sentenceCacheParts.flatMap((p) => p.items) as SyncSnapshot["sentenceCache"],
      reader
    };

    return { ...meta, snapshot };
  }

  async putSnapshot(uid: string, snapshot: SyncSnapshot, deviceName = ""): Promise<SnapshotMeta> {
    const existingMeta = await this.getSnapshotMeta(uid);
    const rev = existingMeta.rev + 1;
    const updatedAt = Date.now();
    const effectiveDevice = deviceName || snapshot.deviceName || existingMeta.deviceName || "talk-client";

    const normalized: SyncSnapshot = {
      ...snapshot,
      version: SYNC_SCHEMA_VERSION,
      updatedAt,
      deviceName: effectiveDevice
    };
    const etag = computeWeakEtag({ rev, snapshot: normalized });

    const existingChunksRes = await this.db
      .prepare("SELECT chunk_id FROM sync_chunks WHERE uid = ?")
      .bind(uid)
      .all<Record<string, unknown>>();
    const existingIds = (existingChunksRes.results || []).map((r) => String(r.chunk_id || "")).filter(Boolean);

    const entries: Array<[string, string]> = [
      ["wordbooks", JSON.stringify(normalized.wordbooks || { version: SYNC_SCHEMA_VERSION, books: [] })],
      ["readerDocs", JSON.stringify(normalized.reader || { docs: [], deletedDocs: {} })]
    ];
    const wordChunks = splitIntoChunks(Array.isArray(normalized.wordCache) ? normalized.wordCache : []);
    const sentenceChunks = splitIntoChunks(Array.isArray(normalized.sentenceCache) ? normalized.sentenceCache : []);

    wordChunks.forEach((chunk, idx) => entries.push([`wordCache_${idx}`, JSON.stringify(chunk)]));
    sentenceChunks.forEach((chunk, idx) => entries.push([`sentenceCache_${idx}`, JSON.stringify(chunk)]));

    const activeIds = new Set(entries.map(([id]) => id));
    const stmts: D1PreparedStatementLike[] = [
      this.db
        .prepare(
          `INSERT INTO spaces (uid, rev, etag, updated_at, device_name)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(uid) DO UPDATE SET
             rev = excluded.rev,
             etag = excluded.etag,
             updated_at = excluded.updated_at,
             device_name = excluded.device_name`
        )
        .bind(uid, rev, etag, updatedAt, effectiveDevice)
    ];

    for (const [chunkId, json] of entries) {
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO sync_chunks (uid, chunk_id, json)
             VALUES (?, ?, ?)
             ON CONFLICT(uid, chunk_id) DO UPDATE SET json = excluded.json`
          )
          .bind(uid, chunkId, json)
      );
    }

    for (const oldId of existingIds) {
      if (!activeIds.has(oldId)) {
        stmts.push(this.db.prepare("DELETE FROM sync_chunks WHERE uid = ? AND chunk_id = ?").bind(uid, oldId));
      }
    }

    await this.db.batch(stmts);
    return { rev, etag, updatedAt, deviceName: effectiveDevice };
  }

  async upsertWords(
    uid: string,
    words: Array<{ key: string; deleted?: boolean; updatedAt?: number; data: Record<string, unknown> }>
  ): Promise<{ rev: number; count: number }> {
    const cleaned = words
      .map((item) => ({
        key: String(item.key || "").trim().toLowerCase(),
        deleted: item.deleted ? 1 : 0,
        updatedAt: Number(item.updatedAt) || Date.now(),
        dataJson: JSON.stringify(item.data || {})
      }))
      .filter((item) => item.key.length > 0);

    if (!cleaned.length) {
      const meta = await this.getSnapshotMeta(uid);
      return { rev: meta.rev, count: 0 };
    }

    const now = Date.now();
    // Atomically reserve a contiguous revision block [startRev..endRev] in a single SQL statement.
    const reserved = await this.db
      .prepare(
        `INSERT INTO spaces (uid, rev, etag, updated_at, device_name)
         VALUES (?, ?, ?, ?, '')
         ON CONFLICT(uid) DO UPDATE SET
           rev = spaces.rev + excluded.rev,
           updated_at = excluded.updated_at
         RETURNING rev`
      )
      .bind(uid, cleaned.length, computeWeakEtag({ empty: true, rev: 0 }), now)
      .first<Record<string, unknown>>();

    const endRev = Number(reserved?.rev) || cleaned.length;
    const startRev = endRev - cleaned.length + 1;

    const stmts = cleaned.map((item, idx) =>
      this.db
        .prepare(
          `INSERT INTO delta_words (uid, word_key, rev, updated_at, deleted, data_json)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(uid, word_key) DO UPDATE SET
             rev = excluded.rev,
             updated_at = excluded.updated_at,
             deleted = excluded.deleted,
             data_json = excluded.data_json`
        )
        .bind(uid, item.key, startRev + idx, item.updatedAt, item.deleted, item.dataJson)
    );

    await this.db.batch(stmts);
    return { rev: endRev, count: cleaned.length };
  }

  async getWordsSince(uid: string, sinceRev: number, limit = 200): Promise<{ rev: number; items: DeltaWordRecord[] }> {
    const meta = await this.getSnapshotMeta(uid);
    const capped = Math.max(1, Math.min(500, limit));
    const res = await this.db
      .prepare(
        `SELECT word_key, rev, updated_at, deleted, data_json
         FROM delta_words
         WHERE uid = ? AND rev > ?
         ORDER BY rev ASC
         LIMIT ?`
      )
      .bind(uid, sinceRev, capped)
      .all<Record<string, unknown>>();

    const items: DeltaWordRecord[] = (res.results || []).map((row) => ({
      key: String(row.word_key || ""),
      rev: Number(row.rev) || 0,
      updatedAt: Number(row.updated_at) || 0,
      deleted: Boolean(row.deleted),
      data: row.data_json ? (JSON.parse(String(row.data_json)) as Record<string, unknown>) : {}
    }));
    return { rev: meta.rev, items };
  }

  async listVaultProfiles(uid: string): Promise<StoredVaultProfile[]> {
    const res = await this.db
      .prepare(
        `SELECT id, name, provider, base_url, model, encrypted_api_key, key_mask,
                enable_thinking, thinking_budget, updated_at
         FROM vault_profiles
         WHERE uid = ?
         ORDER BY updated_at DESC`
      )
      .bind(uid)
      .all<Record<string, unknown>>();
    return (res.results || []).map(mapVaultRow);
  }

  async getVaultProfile(uid: string, id: string): Promise<StoredVaultProfile | null> {
    const row = await this.db
      .prepare(
        `SELECT id, name, provider, base_url, model, encrypted_api_key, key_mask,
                enable_thinking, thinking_budget, updated_at
         FROM vault_profiles
         WHERE uid = ? AND id = ?`
      )
      .bind(uid, id)
      .first<Record<string, unknown>>();
    return row ? mapVaultRow(row) : null;
  }

  async upsertVaultProfile(uid: string, profile: StoredVaultProfile): Promise<StoredVaultProfile> {
    await this.db
      .prepare(
        `INSERT INTO vault_profiles (
           uid, id, name, provider, base_url, model, encrypted_api_key, key_mask,
           enable_thinking, thinking_budget, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(uid, id) DO UPDATE SET
           name = excluded.name,
           provider = excluded.provider,
           base_url = excluded.base_url,
           model = excluded.model,
           encrypted_api_key = excluded.encrypted_api_key,
           key_mask = excluded.key_mask,
           enable_thinking = excluded.enable_thinking,
           thinking_budget = excluded.thinking_budget,
           updated_at = excluded.updated_at`
      )
      .bind(
        uid,
        profile.id,
        profile.name,
        profile.provider,
        profile.baseUrl,
        profile.model,
        profile.encryptedApiKey,
        profile.keyMask,
        profile.enableThinking ? 1 : 0,
        profile.thinkingBudget,
        profile.updatedAt
      )
      .run();
    return profile;
  }

  async deleteVaultProfile(uid: string, id: string): Promise<boolean> {
    const res = await this.db
      .prepare("DELETE FROM vault_profiles WHERE uid = ? AND id = ?")
      .bind(uid, id)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async createSession(session: StoredSession): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO auth_sessions (token_hash, uid, email, name, created_at, expires_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(token_hash) DO UPDATE SET
           uid = excluded.uid,
           email = excluded.email,
           name = excluded.name,
           expires_at = excluded.expires_at,
           last_used_at = excluded.last_used_at`
      )
      .bind(
        session.tokenHash,
        session.uid,
        session.email,
        session.name,
        session.createdAt,
        session.expiresAt,
        session.lastUsedAt
      )
      .run();
  }

  async getSession(tokenHash: string): Promise<StoredSession | null> {
    const row = await this.db
      .prepare(
        `SELECT token_hash, uid, email, name, created_at, expires_at, last_used_at
         FROM auth_sessions
         WHERE token_hash = ?`
      )
      .bind(tokenHash)
      .first<Record<string, unknown>>();
    if (!row) return null;
    return {
      tokenHash: String(row.token_hash || ""),
      uid: String(row.uid || ""),
      email: String(row.email || ""),
      name: String(row.name || ""),
      createdAt: Number(row.created_at) || 0,
      expiresAt: Number(row.expires_at) || 0,
      lastUsedAt: Number(row.last_used_at) || 0
    };
  }

  async touchSession(tokenHash: string, lastUsedAt: number, expiresAt: number): Promise<void> {
    await this.db
      .prepare("UPDATE auth_sessions SET last_used_at = ?, expires_at = ? WHERE token_hash = ?")
      .bind(lastUsedAt, expiresAt, tokenHash)
      .run();
  }

  async deleteSession(tokenHash: string): Promise<boolean> {
    const res = await this.db
      .prepare("DELETE FROM auth_sessions WHERE token_hash = ?")
      .bind(tokenHash)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async deleteUserSessions(uid: string): Promise<number> {
    const res = await this.db
      .prepare("DELETE FROM auth_sessions WHERE uid = ?")
      .bind(uid)
      .run();
    return Number(res.meta?.changes) || 0;
  }

  async getOAuthToken(uid: string): Promise<StoredOAuthToken | null> {
    const row = await this.db
      .prepare(
        `SELECT uid, email, encrypted_refresh_token, scopes, updated_at
         FROM oauth_tokens
         WHERE uid = ?`
      )
      .bind(uid)
      .first<Record<string, unknown>>();
    if (!row) return null;
    return {
      uid: String(row.uid || ""),
      email: String(row.email || ""),
      encryptedRefreshToken: String(row.encrypted_refresh_token || ""),
      scopes: String(row.scopes || ""),
      updatedAt: Number(row.updated_at) || 0
    };
  }

  async upsertOAuthToken(token: StoredOAuthToken): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO oauth_tokens (uid, email, encrypted_refresh_token, scopes, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(uid) DO UPDATE SET
           email = excluded.email,
           encrypted_refresh_token = excluded.encrypted_refresh_token,
           scopes = excluded.scopes,
           updated_at = excluded.updated_at`
      )
      .bind(token.uid, token.email, token.encryptedRefreshToken, token.scopes, token.updatedAt)
      .run();
  }

  async deleteOAuthToken(uid: string): Promise<boolean> {
    const res = await this.db
      .prepare("DELETE FROM oauth_tokens WHERE uid = ?")
      .bind(uid)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }
}
