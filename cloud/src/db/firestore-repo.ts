import { Firestore } from "@google-cloud/firestore";
import { computeWeakEtag, SYNC_SCHEMA_VERSION, type SyncSnapshot } from "../services/sync-merge.js";
import type {
  DeltaWordRecord,
  SnapshotMeta,
  StoredSnapshot,
  StoredVaultProfile,
  TalkRepository
} from "./repository.js";

const MAX_CHUNK_BYTES = 650 * 1024; // stay well below Firestore's 1 MiB document limit

function splitIntoChunks<T>(items: T[], maxBytes = MAX_CHUNK_BYTES): T[][] {
  if (!items.length) return [];
  const chunks: T[][] = [];
  let current: T[] = [];
  let bytes = 2;
  for (const item of items) {
    const size = Buffer.byteLength(JSON.stringify(item), "utf8") + 1;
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

/**
 * Cloud Firestore Native repository engineered for the GCP Free Tier (50k reads/day, 20k writes/day).
 * - Full snapshots are sharded into ~650 KB documents inside users/{uid}/sync_chunks/* (<= ~5 reads per pull).
 * - Encrypted LLM API key profiles live inside users/{uid}/vault_profiles/{id} (AES-256-GCM bound to uid).
 * - Native Android incremental sync uses indexed users/{uid}/words/{wordKey} documents queried by monotonic rev.
 */
export class FirestoreRepository implements TalkRepository {
  readonly kind = "firestore" as const;
  private db: Firestore | null = null;

  constructor(
    private readonly projectId: string,
    private readonly databaseId = "(default)"
  ) {}

  private firestore(): Firestore {
    if (!this.db) {
      this.db = new Firestore({
        ...(this.projectId ? { projectId: this.projectId } : {}),
        databaseId: this.databaseId,
        ignoreUndefinedProperties: true
      });
    }
    return this.db;
  }

  private userDoc(uid: string) {
    return this.firestore().collection("users").doc(uid);
  }

  async getSnapshotMeta(uid: string): Promise<SnapshotMeta> {
    const snap = await this.userDoc(uid).collection("sync_chunks").doc("meta").get();
    if (!snap.exists) {
      return { rev: 0, etag: computeWeakEtag({ empty: true, rev: 0 }), updatedAt: 0, deviceName: "" };
    }
    const d = snap.data() || {};
    return {
      rev: Number(d.rev) || 0,
      etag: String(d.etag || computeWeakEtag({ empty: true, rev: Number(d.rev) || 0 })),
      updatedAt: Number(d.updatedAt) || 0,
      deviceName: String(d.deviceName || "")
    };
  }

  async getSnapshot(uid: string): Promise<StoredSnapshot> {
    const chunksCol = this.userDoc(uid).collection("sync_chunks");
    const allDocs = await chunksCol.get();
    if (allDocs.empty) {
      return {
        rev: 0,
        etag: computeWeakEtag({ empty: true, rev: 0 }),
        updatedAt: 0,
        deviceName: "",
        snapshot: null
      };
    }

    let meta: Record<string, unknown> = {};
    let wordbooks: SyncSnapshot["wordbooks"];
    let reader: SyncSnapshot["reader"];
    const wordCacheParts: Array<{ idx: number; items: unknown[] }> = [];
    const sentenceCacheParts: Array<{ idx: number; items: unknown[] }> = [];

    for (const doc of allDocs.docs) {
      const id = doc.id;
      const data = doc.data();
      if (id === "meta") {
        meta = data;
      } else if (id === "wordbooks" && typeof data.json === "string") {
        wordbooks = JSON.parse(data.json);
      } else if (id === "readerDocs" && typeof data.json === "string") {
        reader = JSON.parse(data.json);
      } else if (id.startsWith("wordCache_") && typeof data.json === "string") {
        wordCacheParts.push({ idx: Number(id.slice(10)) || 0, items: JSON.parse(data.json) });
      } else if (id.startsWith("sentenceCache_") && typeof data.json === "string") {
        sentenceCacheParts.push({ idx: Number(id.slice(14)) || 0, items: JSON.parse(data.json) });
      }
    }

    wordCacheParts.sort((a, b) => a.idx - b.idx);
    sentenceCacheParts.sort((a, b) => a.idx - b.idx);

    const rev = Number(meta.rev) || 0;
    const updatedAt = Number(meta.updatedAt) || 0;
    const deviceName = String(meta.deviceName || "");
    const etag = String(meta.etag || computeWeakEtag({ rev, updatedAt }));

    const snapshot: SyncSnapshot = {
      version: SYNC_SCHEMA_VERSION,
      updatedAt,
      deviceName,
      wordbooks,
      wordCache: wordCacheParts.flatMap((p) => p.items) as SyncSnapshot["wordCache"],
      sentenceCache: sentenceCacheParts.flatMap((p) => p.items) as SyncSnapshot["sentenceCache"],
      reader
    };

    return { rev, etag, updatedAt, deviceName, snapshot };
  }

  async putSnapshot(uid: string, snapshot: SyncSnapshot, deviceName = ""): Promise<SnapshotMeta> {
    const db = this.firestore();
    const chunksCol = this.userDoc(uid).collection("sync_chunks");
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

    const existingDocs = await chunksCol.listDocuments();
    const activeIds = new Set<string>(["meta", "wordbooks", "readerDocs"]);
    const wordChunks = splitIntoChunks(Array.isArray(normalized.wordCache) ? normalized.wordCache : []);
    const sentenceChunks = splitIntoChunks(Array.isArray(normalized.sentenceCache) ? normalized.sentenceCache : []);

    const batch = db.batch();
    batch.set(chunksCol.doc("meta"), {
      rev,
      etag,
      updatedAt,
      deviceName: effectiveDevice,
      wordCacheChunks: wordChunks.length,
      sentenceCacheChunks: sentenceChunks.length
    });
    batch.set(chunksCol.doc("wordbooks"), { json: JSON.stringify(normalized.wordbooks || { version: SYNC_SCHEMA_VERSION, books: [] }) });
    batch.set(chunksCol.doc("readerDocs"), { json: JSON.stringify(normalized.reader || { docs: [], deletedDocs: {} }) });

    wordChunks.forEach((chunk, i) => {
      const docId = `wordCache_${i}`;
      activeIds.add(docId);
      batch.set(chunksCol.doc(docId), { json: JSON.stringify(chunk) });
    });
    sentenceChunks.forEach((chunk, i) => {
      const docId = `sentenceCache_${i}`;
      activeIds.add(docId);
      batch.set(chunksCol.doc(docId), { json: JSON.stringify(chunk) });
    });

    for (const ref of existingDocs) {
      if (!activeIds.has(ref.id)) batch.delete(ref);
    }

    await batch.commit();
    return { rev, etag, updatedAt, deviceName: effectiveDevice };
  }

  async upsertWords(
    uid: string,
    words: Array<{ key: string; deleted?: boolean; updatedAt?: number; data: Record<string, unknown> }>
  ): Promise<{ rev: number; count: number }> {
    const db = this.firestore();
    const userRef = this.userDoc(uid);
    const metaRef = userRef.collection("sync_chunks").doc("meta");
    const wordsCol = userRef.collection("words");

    return db.runTransaction(async (tx) => {
      const metaSnap = await tx.get(metaRef);
      let rev = Number(metaSnap.data()?.rev) || 0;
      let count = 0;

      for (const item of words) {
        const cleanKey = String(item.key || "").trim().toLowerCase();
        if (!cleanKey) continue;
        rev += 1;
        const docId = Buffer.from(cleanKey, "utf8").toString("base64url").slice(0, 180);
        tx.set(wordsCol.doc(docId), {
          key: cleanKey,
          rev,
          updatedAt: Number(item.updatedAt) || Date.now(),
          deleted: Boolean(item.deleted),
          data: item.data || {}
        });
        count += 1;
      }

      tx.set(metaRef, { rev, updatedAt: Date.now() }, { merge: true });
      return { rev, count };
    });
  }

  async getWordsSince(uid: string, sinceRev: number, limit = 200): Promise<{ rev: number; items: DeltaWordRecord[] }> {
    const meta = await this.getSnapshotMeta(uid);
    const capped = Math.max(1, Math.min(500, limit));
    const snap = await this.userDoc(uid)
      .collection("words")
      .where("rev", ">", sinceRev)
      .orderBy("rev", "asc")
      .limit(capped)
      .get();

    const items: DeltaWordRecord[] = snap.docs.map((doc) => {
      const d = doc.data();
      return {
        key: String(d.key || doc.id),
        rev: Number(d.rev) || 0,
        updatedAt: Number(d.updatedAt) || 0,
        deleted: Boolean(d.deleted),
        data: (d.data && typeof d.data === "object" ? d.data : {}) as Record<string, unknown>
      };
    });
    return { rev: meta.rev, items };
  }

  async listVaultProfiles(uid: string): Promise<StoredVaultProfile[]> {
    const snap = await this.userDoc(uid).collection("vault_profiles").get();
    return snap.docs
      .map((doc) => {
        const d = doc.data();
        const provider = d.provider === "anthropic" || d.provider === "google" ? d.provider : "openai";
        return {
          id: String(d.id || doc.id),
          name: String(d.name || doc.id),
          provider,
          baseUrl: String(d.baseUrl || ""),
          model: String(d.model || ""),
          encryptedApiKey: String(d.encryptedApiKey || ""),
          keyMask: String(d.keyMask || ""),
          enableThinking: Boolean(d.enableThinking),
          thinkingBudget: Number(d.thinkingBudget) || 0,
          updatedAt: Number(d.updatedAt) || 0
        } satisfies StoredVaultProfile;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getVaultProfile(uid: string, id: string): Promise<StoredVaultProfile | null> {
    const doc = await this.userDoc(uid).collection("vault_profiles").doc(id).get();
    if (!doc.exists) return null;
    const d = doc.data() || {};
    const provider = d.provider === "anthropic" || d.provider === "google" ? d.provider : "openai";
    return {
      id: String(d.id || doc.id),
      name: String(d.name || doc.id),
      provider,
      baseUrl: String(d.baseUrl || ""),
      model: String(d.model || ""),
      encryptedApiKey: String(d.encryptedApiKey || ""),
      keyMask: String(d.keyMask || ""),
      enableThinking: Boolean(d.enableThinking),
      thinkingBudget: Number(d.thinkingBudget) || 0,
      updatedAt: Number(d.updatedAt) || 0
    };
  }

  async upsertVaultProfile(uid: string, profile: StoredVaultProfile): Promise<StoredVaultProfile> {
    await this.userDoc(uid).collection("vault_profiles").doc(profile.id).set(profile);
    return profile;
  }

  async deleteVaultProfile(uid: string, id: string): Promise<boolean> {
    const ref = this.userDoc(uid).collection("vault_profiles").doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }
}
