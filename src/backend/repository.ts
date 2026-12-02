import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { PluginDatabase } from "@termix-ssh/plugin-sdk/backend";
import type { ProjectFields, ProjectPatch } from "./validation.js";

export interface ProjectRecord {
  id: number;
  userId: string;
  hostId: number;
  name: string;
  path: string;
  tags: string[];
  command: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// ctx.db.define hands the table back untyped and the drizzle handle is the
// server's own, per dialect. Typed at this module's edge instead.
type Table = any;
type Drizzle = any;
type Row = Record<string, any>;
/* eslint-enable @typescript-eslint/no-explicit-any */

export type ProjectRepository = ReturnType<typeof createProjectRepository>;

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((tag) => typeof tag === "string");
  if (typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === "string")
      : [];
  } catch {
    return [];
  }
}

/** A row as the client sees it: tags parsed, flags as booleans, no sync id. */
function toRecord(row: Row): ProjectRecord {
  return {
    id: Number(row.id),
    userId: String(row.userId),
    hostId: Number(row.hostId),
    name: String(row.name),
    path: String(row.path),
    tags: parseTags(row.tags),
    command: row.command ?? null,
    // SQLite and MySQL hand booleans back as 0/1.
    enabled: Boolean(row.enabled),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    lastOpenedAt: row.lastOpenedAt ?? null,
  };
}

/**
 * Per-user project storage. Every query is scoped to the user, so one user
 * can never read or change another's projects.
 *
 * Written without RETURNING so it runs the same on all three engines: an
 * insert is read back by the sync id it was given, an update by its id.
 */
export function createProjectRepository(db: PluginDatabase, table: Table) {
  const client = () => db.client<Drizzle>();
  const owned = (userId: string, id: number) =>
    and(eq(table.id, id), eq(table.userId, userId));

  async function get(
    userId: string,
    id: number,
  ): Promise<ProjectRecord | null> {
    const rows: Row[] = await (
      await client()
    )
      .select()
      .from(table)
      .where(owned(userId, id))
      .limit(1);
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async function write(
    userId: string,
    id: number,
    values: Record<string, unknown>,
  ): Promise<ProjectRecord | null> {
    if (!(await get(userId, id))) return null;
    await (await client()).update(table).set(values).where(owned(userId, id));
    await db.persist();
    return get(userId, id);
  }

  return {
    get,

    /** The user's projects in the order they were saved. */
    async list(userId: string): Promise<ProjectRecord[]> {
      const rows: Row[] = await (
        await client()
      )
        .select()
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(asc(table.id));
      return rows.map(toRecord);
    },

    async create(
      userId: string,
      fields: ProjectFields,
      now = new Date().toISOString(),
    ): Promise<ProjectRecord> {
      const syncId = randomUUID();
      await (await client()).insert(table).values({
        userId,
        hostId: fields.hostId,
        name: fields.name,
        path: fields.path,
        tags: JSON.stringify(fields.tags),
        command: fields.command,
        enabled: fields.enabled,
        syncId,
        createdAt: now,
        updatedAt: now,
      });
      await db.persist();
      const rows: Row[] = await (
        await client()
      )
        .select()
        .from(table)
        .where(eq(table.syncId, syncId))
        .limit(1);
      return toRecord(rows[0]);
    },

    /** Changes only the fields given. Null when the user has no such project. */
    update(
      userId: string,
      id: number,
      patch: ProjectPatch,
      now = new Date().toISOString(),
    ): Promise<ProjectRecord | null> {
      const values: Record<string, unknown> = { ...patch, updatedAt: now };
      if (patch.tags) values.tags = JSON.stringify(patch.tags);
      return write(userId, id, values);
    },

    /** Records an open, for the Recent sort. Leaves updatedAt alone. */
    markOpened(
      userId: string,
      id: number,
      now = new Date().toISOString(),
    ): Promise<ProjectRecord | null> {
      return write(userId, id, { lastOpenedAt: now });
    },

    /** False when the user has no such project. */
    async remove(userId: string, id: number): Promise<boolean> {
      if (!(await get(userId, id))) return false;
      await (await client()).delete(table).where(owned(userId, id));
      await db.persist();
      return true;
    },
  };
}
