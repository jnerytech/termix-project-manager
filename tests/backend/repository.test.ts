import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TestDb } from "@termix-ssh/plugin-sdk/testing";
import { projects } from "../../src/backend/tables.js";
import {
  createProjectRepository,
  type ProjectRepository,
} from "../../src/backend/repository.js";
import type { ProjectFields } from "../../src/backend/validation.js";
import { seededDb } from "./helpers";

const fields = (over: Partial<ProjectFields> = {}): ProjectFields => ({
  hostId: 1,
  name: "api",
  path: "/home/dev/repos/api",
  tags: ["work"],
  command: null,
  enabled: true,
  ...over,
});

let db: TestDb;
let repo: ProjectRepository;

beforeEach(async () => {
  db = await seededDb();
  repo = createProjectRepository(
    db.database,
    await db.database.define(projects),
  );
});

afterEach(() => db.close());

describe("project repository", () => {
  it("creates a project and reads it back with parsed tags and booleans", async () => {
    const created = await repo.create(
      "user-1",
      fields({ tags: ["work", "node"], command: "claude" }),
      "2026-12-02T10:00:00.000Z",
    );
    expect(created).toEqual({
      id: expect.any(Number),
      userId: "user-1",
      hostId: 1,
      name: "api",
      path: "/home/dev/repos/api",
      tags: ["work", "node"],
      command: "claude",
      enabled: true,
      createdAt: "2026-12-02T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
      lastOpenedAt: null,
    });
    expect(await repo.get("user-1", created.id)).toEqual(created);
  });

  it("lists only the user's own projects, in the order saved", async () => {
    await repo.create("user-1", fields({ name: "b" }));
    await repo.create("user-2", fields({ name: "other" }));
    await repo.create("user-1", fields({ name: "a" }));
    const names = (await repo.list("user-1")).map((project) => project.name);
    expect(names).toEqual(["b", "a"]);
  });

  it("updates only the given fields and bumps updatedAt", async () => {
    const created = await repo.create("user-1", fields(), "t1");
    const updated = await repo.update(
      "user-1",
      created.id,
      { tags: ["personal"], enabled: false, command: "npm run dev" },
      "t2",
    );
    expect(updated).toMatchObject({
      name: "api",
      path: "/home/dev/repos/api",
      tags: ["personal"],
      enabled: false,
      command: "npm run dev",
      createdAt: "t1",
      updatedAt: "t2",
    });
  });

  it("records an open without touching updatedAt", async () => {
    const created = await repo.create("user-1", fields(), "t1");
    const opened = await repo.markOpened("user-1", created.id, "t9");
    expect(opened).toMatchObject({ lastOpenedAt: "t9", updatedAt: "t1" });
  });

  it("deletes a project", async () => {
    const created = await repo.create("user-1", fields());
    expect(await repo.remove("user-1", created.id)).toBe(true);
    expect(await repo.get("user-1", created.id)).toBeNull();
    expect(await repo.remove("user-1", created.id)).toBe(false);
  });

  it("never lets one user read, change or delete another's project", async () => {
    const theirs = await repo.create("user-2", fields());
    expect(await repo.get("user-1", theirs.id)).toBeNull();
    expect(await repo.update("user-1", theirs.id, { name: "x" })).toBeNull();
    expect(await repo.markOpened("user-1", theirs.id)).toBeNull();
    expect(await repo.remove("user-1", theirs.id)).toBe(false);
    expect(await repo.get("user-2", theirs.id)).toMatchObject({ name: "api" });
  });

  it("drops a host's projects when the host is deleted", async () => {
    await repo.create("user-1", fields({ hostId: 2 }));
    await repo.create("user-1", fields({ hostId: 3 }));
    db.sqlite.exec("PRAGMA foreign_keys = ON");
    db.sqlite.prepare("DELETE FROM ssh_data WHERE id = ?").run(2);
    const hosts = (await repo.list("user-1")).map((project) => project.hostId);
    expect(hosts).toEqual([3]);
  });

  it("reads corrupt tags as none instead of failing", async () => {
    const created = await repo.create("user-1", fields());
    db.sqlite
      .prepare("UPDATE p_project_manager_projects SET tags = ? WHERE id = ?")
      .run("not json", created.id);
    expect((await repo.get("user-1", created.id))?.tags).toEqual([]);
  });
});
