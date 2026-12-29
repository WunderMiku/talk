import fs from "node:fs/promises";
import path from "node:path";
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

interface PersistedSpace {
  rev: number;
  etag: string;
  updatedAt: number;
  deviceName: string;
  snapshot: SyncSnapshot | null;
  words: Record<string, DeltaWordRecord>;
  vaultProfiles: Record<string, StoredVaultProfile>;
}

/**
 * Local development & unit test repository matching D1Repository semantics.
 */
export class LocalRepository implements TalkRepository {
  readonly kind: "file" | "memory";
  private readonly spaces = new Map<string, PersistedSpace>();
  private readonly sessions = new Map<string, StoredSession>();
  private readonly oauthTokens = new Map<string, StoredOAuthToken>();
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    mode: "file" | "memory",
    private readonly dataDir = ""
  ) {
    this.kind = mode;
  }

  private spaceFile(uid: string): string {
    const safe = uid.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(this.dataDir, `${safe}.json`);
  }

  private async loadSpace(uid: string): Promise<PersistedSpace> {
    const cached = this.spaces.get(uid);
    if (cached) return cached;
    if (this.kind === "file" && this.dataDir) {
      try {
        const raw = await fs.readFile(this.spaceFile(uid), "utf8");
        const parsed = JSON.parse(raw) as PersistedSpace;
        if (parsed && typeof parsed === "object") {
          const normalized: PersistedSpace = {
            rev: Number(parsed.rev) || 0,
            etag: String(parsed.etag || computeWeakEtag({ empty: true, uid })),
            updatedAt: Number(parsed.updatedAt) || 0,
            deviceName: String(parsed.deviceName || ""),
            snapshot: parsed.snapshot || null,
            words: parsed.words && typeof parsed.words === "object" ? parsed.words : {},
            vaultProfiles: parsed.vaultProfiles && typeof parsed.vaultProfiles === "object" ? parsed.vaultProfiles : {}
          };
          this.spaces.set(uid, normalized);
          return normalized;
        }
      } catch {
        // Missing or unreadable file -> initialize empty space
      }
    }
    const fresh: PersistedSpace = {
      rev: 0,
      etag: computeWeakEtag({ empty: true, rev: 0 }),
      updatedAt: 0,
      deviceName: "",
      snapshot: null,
      words: {},
      vaultProfiles: {}
    };
    this.spaces.set(uid, fresh);
    return fresh;
  }

  private async persistSpace(uid: string, space: PersistedSpace): Promise<void> {
    this.spaces.set(uid, space);
    if (this.kind !== "file" || !this.dataDir) return;
    this.writeChain = this.writeChain.then(async () => {
      await fs.mkdir(this.dataDir, { recursive: true });
      const target = this.spaceFile(uid);
      const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(space), "utf8");
      await fs.rename(tmp, target);
    });
    await this.writeChain;
  }

  async getSnapshotMeta(uid: string): Promise<SnapshotMeta> {
    const space = await this.loadSpace(uid);
    return {
      rev: space.rev,
      etag: space.etag,
      updatedAt: space.updatedAt,
      deviceName: space.deviceName
    };
  }

  async getSnapshot(uid: string): Promise<StoredSnapshot> {
    const space = await this.loadSpace(uid);
    return {
      rev: space.rev,
      etag: space.etag,
      updatedAt: space.updatedAt,
      deviceName: space.deviceName,
      snapshot: space.snapshot
    };
  }

  async putSnapshot(uid: string, snapshot: SyncSnapshot, deviceName = ""): Promise<SnapshotMeta> {
    const space = await this.loadSpace(uid);
    const rev = space.rev + 1;
    const updatedAt = Date.now();
    const normalized: SyncSnapshot = {
      ...snapshot,
      version: SYNC_SCHEMA_VERSION,
      updatedAt,
      deviceName: deviceName || snapshot.deviceName || space.deviceName || "talk-client"
    };
    const etag = computeWeakEtag({ rev, snapshot: normalized });
    const next: PersistedSpace = {
      ...space,
      rev,
      etag,
      updatedAt,
      deviceName: normalized.deviceName || "",
      snapshot: normalized
    };
    await this.persistSpace(uid, next);
    return { rev, etag, updatedAt, deviceName: next.deviceName };
  }

  async upsertWords(
    uid: string,
    words: Array<{ key: string; deleted?: boolean; updatedAt?: number; data: Record<string, unknown> }>
  ): Promise<{ rev: number; count: number }> {
    const space = await this.loadSpace(uid);
    let rev = space.rev;
    const nextWords = { ...space.words };
    let count = 0;
    for (const item of words) {
      const cleanKey = String(item.key || "").trim().toLowerCase();
      if (!cleanKey) continue;
      rev += 1;
      nextWords[cleanKey] = {
        key: cleanKey,
        rev,
        updatedAt: Number(item.updatedAt) || Date.now(),
        deleted: Boolean(item.deleted),
        data: item.data || {}
      };
      count += 1;
    }
    await this.persistSpace(uid, { ...space, rev, words: nextWords, updatedAt: Date.now() });
    return { rev, count };
  }

  async getWordsSince(uid: string, sinceRev: number, limit = 200): Promise<{ rev: number; items: DeltaWordRecord[] }> {
    const space = await this.loadSpace(uid);
    const items = Object.values(space.words)
      .filter((w) => w.rev > sinceRev)
      .sort((a, b) => a.rev - b.rev)
      .slice(0, Math.max(1, Math.min(500, limit)));
    return { rev: space.rev, items };
  }

  async listVaultProfiles(uid: string): Promise<StoredVaultProfile[]> {
    const space = await this.loadSpace(uid);
    return Object.values(space.vaultProfiles).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getVaultProfile(uid: string, id: string): Promise<StoredVaultProfile | null> {
    const space = await this.loadSpace(uid);
    return space.vaultProfiles[id] || null;
  }

  async upsertVaultProfile(uid: string, profile: StoredVaultProfile): Promise<StoredVaultProfile> {
    const space = await this.loadSpace(uid);
    const nextProfiles = { ...space.vaultProfiles, [profile.id]: profile };
    await this.persistSpace(uid, { ...space, vaultProfiles: nextProfiles });
    return profile;
  }

  async deleteVaultProfile(uid: string, id: string): Promise<boolean> {
    const space = await this.loadSpace(uid);
    if (!space.vaultProfiles[id]) return false;
    const nextProfiles = { ...space.vaultProfiles };
    delete nextProfiles[id];
    await this.persistSpace(uid, { ...space, vaultProfiles: nextProfiles });
    return true;
  }

  async createSession(session: StoredSession): Promise<void> {
    this.sessions.set(session.tokenHash, { ...session });
  }

  async getSession(tokenHash: string): Promise<StoredSession | null> {
    const s = this.sessions.get(tokenHash);
    return s ? { ...s } : null;
  }

  async touchSession(tokenHash: string, lastUsedAt: number, expiresAt: number): Promise<void> {
    const s = this.sessions.get(tokenHash);
    if (s) {
      this.sessions.set(tokenHash, { ...s, lastUsedAt, expiresAt });
    }
  }

  async deleteSession(tokenHash: string): Promise<boolean> {
    return this.sessions.delete(tokenHash);
  }

  async deleteUserSessions(uid: string): Promise<number> {
    let removed = 0;
    for (const [k, v] of this.sessions.entries()) {
      if (v.uid === uid) {
        this.sessions.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  async getOAuthToken(uid: string): Promise<StoredOAuthToken | null> {
    const t = this.oauthTokens.get(uid);
    return t ? { ...t } : null;
  }

  async upsertOAuthToken(token: StoredOAuthToken): Promise<void> {
    this.oauthTokens.set(token.uid, { ...token });
  }

  async deleteOAuthToken(uid: string): Promise<boolean> {
    return this.oauthTokens.delete(uid);
  }
}
