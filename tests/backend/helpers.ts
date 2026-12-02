import { fileURLToPath } from "node:url";
import { createTestDb, type TestDb } from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import manifestJson from "../../manifest.json";

export const pluginDir = fileURLToPath(new URL("../..", import.meta.url));
export const manifest = manifestJson as unknown as PluginManifest;

/** An in-memory database with the plugin's migrations, two users and hosts 1-3. */
export async function seededDb(): Promise<TestDb> {
  const db = await createTestDb(pluginDir);
  for (const user of ["user-1", "user-2"]) {
    db.sqlite
      .prepare("INSERT INTO users (id, username) VALUES (?, ?)")
      .run(user, user);
  }
  for (const id of [1, 2, 3]) {
    db.sqlite.prepare("INSERT INTO ssh_data (id) VALUES (?)").run(id);
  }
  return db;
}
