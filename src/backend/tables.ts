import {
  boolean,
  defineTable,
  id,
  refHost,
  refUser,
  text,
  timestamp,
  varchar,
} from "@termix-ssh/plugin-sdk/db";

/**
 * Saved projects: a host, a folder on it and an optional command to run
 * there. One row per project, owned by one user. Stored as
 * p_project_manager_projects.
 *
 * Tags are a JSON array kept as text and parsed by the repository, so they
 * read back the same on SQLite, PostgreSQL and MySQL. A project goes with its
 * host (refHost cascades).
 */
export const projects = defineTable(
  "projects",
  {
    id: id(),
    userId: refUser(),
    hostId: refHost(),
    name: varchar(120).notNull(),
    path: text().notNull(),
    tags: text().notNull().default("[]"),
    command: text(),
    enabled: boolean().notNull().default(true),
    syncId: varchar().unique(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp().notNull().defaultNow(),
    lastOpenedAt: timestamp(),
  },
  {
    indexes: [
      { name: "idx_p_project_manager_projects_user_id", columns: ["userId"] },
    ],
  },
);

// termix-plugin migrations reads this list.
export const tables = [projects];
