import { describe, expect, it } from "vitest";
import {
  allTags,
  filterProjects,
  groupByTag,
  hostLabel,
  NO_TAGS,
  parseTagInput,
  readSort,
  sortProjects,
} from "../../src/frontend/filtering";
import type { HostInfo, Project } from "../../src/frontend/types";

const project = (id: number, over: Partial<Project> = {}): Project => ({
  id,
  userId: "user-1",
  hostId: 1,
  name: `p${id}`,
  path: `/srv/p${id}`,
  tags: [],
  command: null,
  enabled: true,
  createdAt: "",
  updatedAt: "",
  lastOpenedAt: null,
  ...over,
});

const hosts = new Map<number, HostInfo>([
  [1, { id: 1, name: "wsl", ip: "127.0.0.1", username: "dev" }],
  [2, { id: 2, name: "", ip: "10.0.0.2", username: "root" }],
]);

const none = { query: "", tags: [], showDisabled: false };

describe("hostLabel", () => {
  it("prefers the name, else user@address", () => {
    expect(hostLabel(hosts.get(1))).toBe("wsl");
    expect(hostLabel(hosts.get(2))).toBe("root@10.0.0.2");
    expect(hostLabel(undefined)).toBe("");
  });
});

describe("allTags", () => {
  it("lists each tag once, sorted, first spelling kept", () => {
    const list = [
      project(1, { tags: ["Work", "node"] }),
      project(2, { tags: ["work", "Api"] }),
    ];
    expect(allTags(list)).toEqual(["Api", "node", "Work"]);
  });
});

describe("filterProjects", () => {
  const list = [
    project(1, { name: "Termix plugin", tags: ["work"] }),
    project(2, { hostId: 2, path: "/opt/billing", tags: ["Personal"] }),
    project(3, { name: "scratch" }),
    project(4, { name: "old", enabled: false, tags: ["work"] }),
  ];
  const ids = (filter: Partial<typeof none>) =>
    filterProjects(list, { ...none, ...filter }, hosts).map((p) => p.id);

  it("hides disabled projects unless asked", () => {
    expect(ids({})).toEqual([1, 2, 3]);
    expect(ids({ showDisabled: true })).toEqual([1, 2, 3, 4]);
  });

  it("searches name, path, host and tags, case-insensitively", () => {
    expect(ids({ query: "TERMIX" })).toEqual([1]);
    expect(ids({ query: "billing" })).toEqual([2]);
    expect(ids({ query: "root@10" })).toEqual([2]);
    expect(ids({ query: "personal" })).toEqual([2]);
    expect(ids({ query: "  " })).toEqual([1, 2, 3]);
  });

  it("keeps projects with any of the chosen tags", () => {
    expect(ids({ tags: ["WORK"] })).toEqual([1]);
    expect(ids({ tags: ["work", "personal"] })).toEqual([1, 2]);
  });

  it("can pick the untagged projects, alone or with tags", () => {
    expect(ids({ tags: [NO_TAGS] })).toEqual([3]);
    expect(ids({ tags: [NO_TAGS, "work"] })).toEqual([1, 3]);
  });

  it("combines the search with the tag filter", () => {
    expect(ids({ tags: ["work"], query: "scratch" })).toEqual([]);
  });
});

describe("groupByTag", () => {
  it("puts a project under each of its tags, then the untagged ones", () => {
    const list = [
      project(1, { tags: ["b", "a"] }),
      project(2, { tags: ["A"] }),
      project(3),
    ];
    expect(
      groupByTag(list).map((g) => [g.tag, g.projects.map((p) => p.id)]),
    ).toEqual([
      ["a", [1, 2]],
      ["b", [1]],
      [null, [3]],
    ]);
  });

  it("leaves out the untagged group when every project has a tag", () => {
    expect(groupByTag([project(1, { tags: ["x"] })])).toHaveLength(1);
  });
});

describe("parseTagInput", () => {
  it("splits on commas and drops blanks", () => {
    expect(parseTagInput(" work, node ,, ")).toEqual(["work", "node"]);
    expect(parseTagInput("")).toEqual([]);
  });
});

describe("sortProjects", () => {
  const list = [
    project(1, {
      name: "beta",
      hostId: 2,
      path: "/b",
      lastOpenedAt: "2026-12-01T10:00:00Z",
    }),
    project(2, { name: "Alpha", hostId: 1, path: "/z" }),
    project(3, {
      name: "gamma",
      hostId: 1,
      path: "/a",
      lastOpenedAt: "2026-12-02T09:00:00Z",
    }),
    project(4, { name: "alpha 10", hostId: 1, path: "/m" }),
  ];
  const ids = (sortBy: Parameters<typeof sortProjects>[1]) =>
    sortProjects(list, sortBy, hosts).map((p) => p.id);

  it("keeps the saved order", () => {
    expect(ids("saved")).toEqual([1, 2, 3, 4]);
  });

  it("sorts by name, ignoring case", () => {
    expect(ids("name")).toEqual([2, 4, 1, 3]);
  });

  it("sorts by host label, then folder", () => {
    // root@10.0.0.2 sorts before wsl.
    expect(ids("path")).toEqual([1, 3, 4, 2]);
  });

  it("puts the last opened first and the never opened after, by name", () => {
    expect(ids("recent")).toEqual([3, 1, 2, 4]);
  });

  it("does not change the list it was given", () => {
    sortProjects(list, "name", hosts);
    expect(list.map((p) => p.id)).toEqual([1, 2, 3, 4]);
  });
});

describe("readSort", () => {
  it("falls back to name for anything unknown", () => {
    expect(readSort("recent")).toBe("recent");
    expect(readSort("size")).toBe("name");
    expect(readSort(undefined)).toBe("name");
  });
});
