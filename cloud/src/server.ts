import path from "node:path";
import { serve } from "@hono/node-server";
import { loadConfig } from "./config.js";
import { createTalkCloudApp } from "./app.js";
import { createNodeStaticFallback } from "./node-static.js";
import { FirestoreRepository } from "./db/firestore-repo.js";
import { LocalRepository } from "./db/local-repo.js";
import type { TalkRepository } from "./db/repository.js";

const config = loadConfig();

let repo: TalkRepository;
if (config.storageBackend === "firestore") {
  repo = new FirestoreRepository(config.gcpProjectId, config.firestoreDatabaseId);
} else if (config.storageBackend === "memory") {
  repo = new LocalRepository("memory");
} else {
  repo = new LocalRepository("file", path.resolve(config.dataDir));
}

const staticFallback = config.staticDir ? createNodeStaticFallback(config.staticDir) : undefined;
const app = createTalkCloudApp({ config, repo, enableCompression: true, staticFallback });

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: "0.0.0.0"
  },
  (info) => {
    console.log(
      `[talk-cloud] listening on http://0.0.0.0:${info.port} (backend=${repo.kind}, static=${config.staticDir || "disabled"})`
    );
  }
);

function shutdown(signal: string) {
  console.log(`[talk-cloud] received ${signal}, closing HTTP server gracefully...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
