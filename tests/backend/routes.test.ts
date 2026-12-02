import { afterEach, describe, expect, it } from "vitest";
import { startServer, type TestServer } from "./helpers";

let server: TestServer;

afterEach(() => server.close());

const project = {
  hostId: 1,
  name: "api",
  path: "/home/dev/repos/api",
  tags: ["work"],
  command: "claude",
};

async function create(body: unknown = project, user = "user-1") {
  return server.request("POST", "/projects", { user, body });
}

describe("projects routes", () => {
  it("creates a project and lists it", async () => {
    server = await startServer();
    const created = await create();
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      ...project,
      id: expect.any(Number),
      userId: "user-1",
      enabled: true,
      lastOpenedAt: null,
    });

    const list = await server.request("GET", "/projects");
    expect(list.status).toBe(200);
    expect(list.body.projects).toEqual([created.body]);
  });

  it("answers 400 for invalid input", async () => {
    server = await startServer();
    expect((await create({ ...project, path: "relative" })).status).toBe(400);
    expect((await create({ ...project, name: " " })).status).toBe(400);
    expect((await create({ ...project, command: "a\nb" })).status).toBe(400);
    expect((await create("text")).status).toBe(400);
  });

  it("refuses a host the user cannot connect to", async () => {
    server = await startServer();
    const created = await create({ ...project, hostId: 3 });
    expect(created.status).toBe(403);
    expect((await server.request("GET", "/projects")).body.projects).toEqual(
      [],
    );
  });

  it("changes only the fields sent", async () => {
    server = await startServer();
    const { body } = await create();
    const patched = await server.request("PATCH", `/projects/${body.id}`, {
      body: { name: "api v2", command: "", enabled: false },
    });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({
      name: "api v2",
      command: null,
      enabled: false,
      path: project.path,
      tags: project.tags,
    });
  });

  it("checks the host again when a patch moves the project", async () => {
    server = await startServer();
    const { body } = await create();
    const moved = await server.request("PATCH", `/projects/${body.id}`, {
      body: { hostId: 3 },
    });
    expect(moved.status).toBe(403);
    const ok = await server.request("PATCH", `/projects/${body.id}`, {
      body: { hostId: 2 },
    });
    expect(ok.body.hostId).toBe(2);
  });

  it("refuses a patch with an unknown field or nothing in it", async () => {
    server = await startServer();
    const { body } = await create();
    for (const patch of [{}, { userId: "user-2" }]) {
      const res = await server.request("PATCH", `/projects/${body.id}`, {
        body: patch,
      });
      expect(res.status).toBe(400);
    }
  });

  it("records an open", async () => {
    server = await startServer();
    const { body } = await create();
    const opened = await server.request("POST", `/projects/${body.id}/opened`);
    expect(opened.status).toBe(200);
    expect(opened.body.lastOpenedAt).toEqual(expect.any(String));
  });

  it("deletes a project", async () => {
    server = await startServer();
    const { body } = await create();
    const removed = await server.request("DELETE", `/projects/${body.id}`);
    expect(removed.status).toBe(204);
    expect(
      (await server.request("DELETE", `/projects/${body.id}`)).status,
    ).toBe(404);
  });

  it("answers 404 for ids that are not numbers", async () => {
    server = await startServer();
    for (const [method, path] of [
      ["PATCH", "/projects/abc"],
      ["DELETE", "/projects/-1"],
      ["POST", "/projects/1.5/opened"],
    ]) {
      const res = await server.request(method, path, { body: { name: "x" } });
      expect(res.status).toBe(404);
    }
  });

  it("keeps each user's projects to themselves", async () => {
    server = await startServer();
    const { body: mine } = await create();
    await create({ ...project, hostId: 2, name: "theirs" }, "user-2");

    const theirList = await server.request("GET", "/projects", {
      user: "user-2",
    });
    expect(
      theirList.body.projects.map((p: { name: string }) => p.name),
    ).toEqual(["theirs"]);

    const asOther = { user: "user-2", body: { name: "hijack" } };
    for (const [method, path] of [
      ["PATCH", `/projects/${mine.id}`],
      ["POST", `/projects/${mine.id}/opened`],
      ["DELETE", `/projects/${mine.id}`],
    ]) {
      expect((await server.request(method, path, asOther)).status).toBe(404);
    }
    const still = await server.request("GET", "/projects");
    expect(still.body.projects[0].name).toBe("api");
  });

  it("refuses every route without the use permission", async () => {
    server = await startServer({ permissions: [] });
    for (const [method, path] of [
      ["GET", "/projects"],
      ["POST", "/projects"],
      ["PATCH", "/projects/1"],
      ["DELETE", "/projects/1"],
      ["POST", "/projects/1/opened"],
    ]) {
      const res = await server.request(method, path, { body: project });
      expect(res.status).toBe(403);
    }
  });
});
