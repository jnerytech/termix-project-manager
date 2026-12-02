import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import {
  renderWithApp,
  type RenderedPluginApp,
} from "@termix-ssh/plugin-sdk/testing";
import type { PluginManifest } from "@termix-ssh/plugin-sdk/manifest";
import * as plugin from "../../src/frontend/index";
import manifestJson from "../../manifest.json";
import locales from "../../locales/en.json";
import type { Project } from "../../src/frontend/types";

const manifest = manifestJson as unknown as PluginManifest;

const hosts = [
  { id: 1, name: "wsl", ip: "127.0.0.1", username: "dev", enableSsh: true },
  { id: 2, name: "prod", ip: "10.0.0.2", username: "root", enableSsh: true },
];

const project = (id: number, over: Partial<Project> = {}): Project => ({
  id,
  userId: "user-1",
  hostId: 1,
  name: `project-${id}`,
  path: `/home/dev/repos/p${id}`,
  tags: [],
  command: null,
  enabled: true,
  createdAt: "",
  updatedAt: "",
  lastOpenedAt: null,
  ...over,
});

function fakeApi(projects: Project[]) {
  return {
    get: vi.fn(async () => ({ data: { projects } })),
    post: vi.fn(async (_path: string, body: unknown) => ({ data: body })),
    patch: vi.fn(async (_path: string, body: unknown) => ({ data: body })),
    delete: vi.fn(async () => ({ data: null })),
  };
}

let rendered: RenderedPluginApp | null = null;

afterEach(async () => {
  await rendered?.deactivate();
  rendered = null;
});

async function renderPanel(projects: Project[]) {
  const api = fakeApi(projects);
  rendered = await renderWithApp(plugin, {
    manifest,
    locales,
    hosts,
    api: api as never,
  });
  rendered.renderPanel("projects", { active: true });
  return api;
}

describe(`${manifest.id} activate`, () => {
  it("registers the rail item and the projects panel", async () => {
    rendered = await renderWithApp(plugin, { manifest, locales });
    expect(rendered.registered.panels()).toEqual(["projects"]);
    expect(rendered.registered.railItems()).toEqual([
      expect.objectContaining({
        id: "projects",
        permission: "project-manager.use",
      }),
    ]);
  });
});

describe("command palette", () => {
  it("lists enabled projects, recently opened first", async () => {
    const api = fakeApi([
      project(1, { name: "old" }),
      project(2, { name: "recent", lastOpenedAt: "2026-12-02T10:00:00Z" }),
      project(3, { name: "off", enabled: false }),
    ]);
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      hosts,
      permissions: ["project-manager.use"],
      api: api as never,
    });
    expect(rendered.registered.paletteGroups()).toEqual(["projects"]);
    const items = await rendered.loadPaletteGroup("projects");
    expect(items.map((item) => item.title)).toEqual(["recent", "old"]);
    expect(items[0]).toMatchObject({
      description: "wsl:/home/dev/repos/p2",
      hint: locales.palette.hint,
    });
  });

  it("is empty without the use permission", async () => {
    rendered = await renderWithApp(plugin, {
      manifest,
      locales,
      hosts,
      permissions: [],
      api: fakeApi([project(1)]) as never,
    });
    expect(await rendered.loadPaletteGroup("projects")).toEqual([]);
  });
});

describe("projects panel", () => {
  /** Opens a host, or All projects, from the panel's first level. */
  const enter = async (label: string) =>
    fireEvent.click(await screen.findByText(label));

  it("lists the hosts first, with their project counts", async () => {
    await renderPanel([
      project(1, { hostId: 1 }),
      project(2, { hostId: 1 }),
      project(3, { hostId: 2, enabled: false }),
    ]);
    expect(await screen.findByText("wsl")).toBeTruthy();
    expect(screen.getByText("prod")).toBeTruthy();
    expect(screen.getByText(locales.panel.allProjects)).toBeTruthy();
    expect(screen.getByText("dev@127.0.0.1")).toBeTruthy();
    // Disabled projects do not count: 2 on wsl and in all, 0 on prod.
    expect(screen.getAllByText("2").length).toBe(2);
    expect(screen.getByText("0")).toBeTruthy();
    expect(screen.queryByText("project-1")).toBeNull();
  });

  it("finds a host by the name of a project on it", async () => {
    await renderPanel([project(1, { hostId: 2, name: "billing" })]);
    await screen.findByText("wsl");
    fireEvent.change(screen.getByPlaceholderText(locales.panel.searchHosts), {
      target: { value: "bill" },
    });
    expect(screen.queryByText("wsl")).toBeNull();
    expect(screen.getByText("prod")).toBeTruthy();
  });

  it("opens a host's projects and goes back", async () => {
    await renderPanel([
      project(1, { hostId: 1, name: "api" }),
      project(2, { hostId: 2, name: "site" }),
    ]);
    await enter("wsl");
    expect(await screen.findByText("api")).toBeTruthy();
    expect(screen.queryByText("site")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: locales.panel.back }));
    expect(await screen.findByText("prod")).toBeTruthy();
    expect(screen.queryByText("api")).toBeNull();
  });

  it("shows the empty state inside a host", async () => {
    await renderPanel([]);
    await enter("wsl");
    expect(await screen.findByText(locales.panel.empty)).toBeTruthy();
  });

  it("lists projects with host, path, command and tags", async () => {
    await renderPanel([
      project(1, { name: "api", tags: ["work"], command: "claude" }),
    ]);
    await enter(locales.panel.allProjects);
    expect(await screen.findByText("api")).toBeTruthy();
    expect(screen.getByText("wsl:/home/dev/repos/p1")).toBeTruthy();
    expect(screen.getByText("claude")).toBeTruthy();
    // The tag shows as a badge on the row and as a filter chip.
    expect(screen.getAllByText("work").length).toBe(2);
  });

  it("filters by search and by tag", async () => {
    await renderPanel([
      project(1, { name: "api", tags: ["work"] }),
      project(2, { name: "blog", tags: ["personal"] }),
      project(3, { name: "notes" }),
    ]);
    await enter(locales.panel.allProjects);
    await screen.findByText("api");

    fireEvent.change(screen.getByPlaceholderText(locales.panel.search), {
      target: { value: "blo" },
    });
    expect(screen.queryByText("api")).toBeNull();
    expect(screen.getByText("blog")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(locales.panel.search), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: locales.panel.noTags }));
    expect(screen.getByText("notes")).toBeTruthy();
    expect(screen.queryByText("api")).toBeNull();
    expect(screen.queryByText("blog")).toBeNull();
  });

  it("hides disabled projects until asked", async () => {
    await renderPanel([
      project(1, { name: "live" }),
      project(2, { name: "old", enabled: false }),
    ]);
    await enter("wsl");
    await screen.findByText("live");
    expect(screen.queryByText("old")).toBeNull();
    const show = locales.panel.showDisabled.replace("{{count}}", "1");
    fireEvent.click(screen.getByRole("button", { name: show }));
    expect(screen.getByText("old")).toBeTruthy();
  });

  it("starts a new project on the host being shown", async () => {
    const api = await renderPanel([]);
    await enter("prod");
    await screen.findByText(locales.panel.empty);
    fireEvent.click(screen.getByRole("button", { name: locales.panel.add }));

    fireEvent.change(await screen.findByLabelText(locales.dialog.name), {
      target: { value: "termix plugin" },
    });
    fireEvent.change(screen.getByLabelText(locales.dialog.path), {
      target: { value: "/home/dev/repos/ws-termix-plugin" },
    });
    fireEvent.change(screen.getByLabelText(locales.dialog.tags), {
      target: { value: "work, termix" },
    });
    fireEvent.change(screen.getByLabelText(locales.dialog.command), {
      target: { value: "claude" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/projects", {
        hostId: 2,
        name: "termix plugin",
        path: "/home/dev/repos/ws-termix-plugin",
        tags: ["work", "termix"],
        command: "claude",
      }),
    );
  });
});
