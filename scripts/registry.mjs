#!/usr/bin/env node
/**
 * Adds the current version to registry/index.json, the custom Termix plugin
 * registry this repo serves from GitHub:
 *
 *   https://raw.githubusercontent.com/jnerytech/termix-project-manager/main/registry/index.json
 *
 * Run after `npm run build && npm run pack` and `termix-plugin sign`, then
 * publish the GitHub release v<version> with the .tmxplug and its .sig, and
 * commit the index. See "Publicar uma versão" in README.md.
 *
 * Termix checks every download against the sha256 and the Ed25519 signature
 * listed here, with the public key pinned when the registry was added.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const OWNER_REPO = "jnerytech/termix-project-manager";
const PUBLIC_KEY = "TGc924TavR4+HmiiiOex6SCKWTSrDBfOV3ch2e6xO8A=";
const INDEX = "registry/index.json";

const manifest = JSON.parse(read("manifest.json"));
const { id, version } = manifest;
const file = `${id}-${version}.tmxplug`;
const artifact = path.join(root, file);
const sigFile = `${artifact}.sig`;

for (const needed of [artifact, sigFile]) {
  if (!fs.existsSync(needed)) {
    console.error(`${path.basename(needed)} is missing: pack and sign first.`);
    process.exit(1);
  }
}

const buffer = fs.readFileSync(artifact);
const signature = fs.readFileSync(sigFile, "utf8").trim();

// Refuse a signature the pinned key would reject, before anything is listed.
const verified = crypto.verify(
  null,
  crypto.createHash("sha256").update(buffer).digest(),
  crypto.createPublicKey({
    key: Buffer.concat([
      Buffer.from("302a300506032b6570032100", "hex"),
      Buffer.from(PUBLIC_KEY, "base64"),
    ]),
    format: "der",
    type: "spki",
  }),
  Buffer.from(signature, "base64"),
);
if (!verified) {
  console.error(
    `${path.basename(sigFile)} was not made with the registry key.`,
  );
  process.exit(1);
}

/** This version's section of CHANGELOG.md, without its heading. */
function changelogNotes() {
  const sections = read("CHANGELOG.md").split(/^## /m);
  const own = sections.find((section) => section.startsWith(`${version}\n`));
  return own ? own.slice(version.length).trim() : "";
}

const release = {
  version,
  api: manifest.engine.api.replace(/^[^\d]*/, "").split(".")[0],
  url: `https://github.com/${OWNER_REPO}/releases/download/v${version}/${file}`,
  sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
  signature,
  size: buffer.length,
  capabilities: manifest.capabilities,
  engine: { api: manifest.engine.api, termix: manifest.engine.termix },
  releaseNotesUrl: `https://github.com/${OWNER_REPO}/releases/tag/v${version}`,
  publishedAt: new Date().toISOString(),
  notes: changelogNotes(),
};

const indexPath = path.join(root, INDEX);
const index = fs.existsSync(indexPath)
  ? JSON.parse(fs.readFileSync(indexPath, "utf8"))
  : {};
const previous = index.plugins?.find((plugin) => plugin.id === id);
// API 2 releases go in "gated": builds too old to check engine.termix skip
// that list, the way the official registry does it.
const listKey = Number(release.api) >= 2 ? "gated" : "versions";
const keep = (list = []) => list.filter((entry) => entry.version !== version);

const plugin = {
  id,
  name: manifest.name,
  description: manifest.description,
  author: manifest.author?.name ?? "",
  category: manifest.category,
  repository: manifest.repository,
  icon: manifest.icon,
  features: manifest.features ?? [],
  docs: manifest.docs,
  contributes: Object.keys(manifest.contributes ?? {}).sort(),
  versions: keep(previous?.versions),
  gated: keep(previous?.gated),
};
plugin[listKey] = [release, ...plugin[listKey]];

const next = {
  registry: "jnerytech",
  name: "jnerytech Termix plugins",
  apiVersion: 1,
  publicKey: PUBLIC_KEY,
  updatedAt: release.publishedAt,
  plugins: [
    ...(index.plugins ?? []).filter((entry) => entry.id !== id),
    plugin,
  ],
};

fs.mkdirSync(path.dirname(indexPath), { recursive: true });
fs.writeFileSync(indexPath, `${JSON.stringify(next, null, 2)}\n`);
console.log(
  `${INDEX}: ${id} ${version} (${listKey}), sha256 ${release.sha256}`,
);
