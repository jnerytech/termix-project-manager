import { describe, expect, it } from "vitest";
import {
  checkCommand,
  checkNewProject,
  checkPath,
  checkProjectPatch,
  checkTags,
  LIMITS,
} from "../../src/backend/validation.js";

const valid = { hostId: 1, name: "api", path: "/home/dev/repos/api" };

describe("checkNewProject", () => {
  it("accepts a minimal project and fills the defaults", () => {
    expect(checkNewProject(valid)).toEqual({
      ok: true,
      value: { ...valid, tags: [], command: null, enabled: true },
    });
  });

  it("trims every text field", () => {
    const result = checkNewProject({
      hostId: 2,
      name: "  api ",
      path: " ~/src ",
      tags: [" work "],
      command: "  claude ",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        hostId: 2,
        name: "api",
        path: "~/src",
        tags: ["work"],
        command: "claude",
        enabled: true,
      },
    });
  });

  it.each([
    ["no body", null],
    ["an array", []],
    ["no host", { ...valid, hostId: undefined }],
    ["a host id as text", { ...valid, hostId: "1" }],
    ["a fractional host id", { ...valid, hostId: 1.5 }],
    ["a blank name", { ...valid, name: "   " }],
    ["a long name", { ...valid, name: "x".repeat(LIMITS.name + 1) }],
    ["no path", { ...valid, path: "" }],
    ["enabled as text", { ...valid, enabled: "yes" }],
  ])("refuses %s", (_label, body) => {
    expect(checkNewProject(body).ok).toBe(false);
  });
});

describe("checkPath", () => {
  it.each(["/", "/srv/app", "~", "~/repos/app", "/with space/it's"])(
    "accepts %s",
    (path) => {
      expect(checkPath(path)).toEqual({ ok: true, value: path });
    },
  );

  it.each([
    "repos/app",
    "./app",
    "~user/app",
    "C:\\code",
    "/a\nrm -rf ~",
    "/a\0b",
  ])("refuses %j", (path) => {
    expect(checkPath(path).ok).toBe(false);
  });
});

describe("checkTags", () => {
  it("drops empties and repeats, keeping the first spelling", () => {
    expect(checkTags(["Work", " ", "work", "personal", "WORK"])).toEqual({
      ok: true,
      value: ["Work", "personal"],
    });
  });

  it("treats a missing list as no tags", () => {
    expect(checkTags(undefined)).toEqual({ ok: true, value: [] });
  });

  it.each([
    ["a string", "work"],
    ["a number inside", ["work", 1]],
    ["a long tag", ["x".repeat(LIMITS.tag + 1)]],
    [
      "too many tags",
      Array.from({ length: LIMITS.tags + 1 }, (_, i) => `t${i}`),
    ],
  ])("refuses %s", (_label, tags) => {
    expect(checkTags(tags).ok).toBe(false);
  });
});

describe("checkCommand", () => {
  it("turns blank into no command", () => {
    expect(checkCommand("  ")).toEqual({ ok: true, value: null });
    expect(checkCommand(null)).toEqual({ ok: true, value: null });
  });

  it("keeps a single line as typed, trimmed", () => {
    expect(checkCommand(" npm run dev -- --port 3000 ")).toEqual({
      ok: true,
      value: "npm run dev -- --port 3000",
    });
  });

  it("refuses more than one line", () => {
    expect(checkCommand("claude\nrm -rf ~").ok).toBe(false);
    expect(checkCommand("claude\r").ok).toBe(true); // trimmed away
    expect(checkCommand("a\rb").ok).toBe(false);
  });
});

describe("checkProjectPatch", () => {
  it("returns only the fields given", () => {
    expect(checkProjectPatch({ enabled: false, tags: ["a"] })).toEqual({
      ok: true,
      value: { enabled: false, tags: ["a"] },
    });
  });

  it("allows clearing the command", () => {
    expect(checkProjectPatch({ command: "" })).toEqual({
      ok: true,
      value: { command: null },
    });
  });

  it.each([
    ["an empty patch", {}],
    ["an unknown field", { userId: "user-2" }],
    ["a bad path", { path: "relative" }],
    ["a blank name", { name: "" }],
  ])("refuses %s", (_label, body) => {
    expect(checkProjectPatch(body).ok).toBe(false);
  });
});
