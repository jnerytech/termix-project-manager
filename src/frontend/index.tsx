import { FolderGit2 } from "lucide-react";
import { toast } from "sonner";
import type {
  PaletteItem,
  PanelProps,
  PluginHostRecord,
  TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import { ProjectsPanel } from "./ProjectsPanel";
import { createProjectsApi } from "./projects-api";
import { hostLabel, sortProjects } from "./filtering";
import {
  openProject,
  type TerminalBridge,
  type TerminalSession,
} from "./open-project";
import type { HostInfo, Project } from "./types";

const PANEL_ID = "projects";

export function activate(app: TermixApp): void {
  const api = createProjectsApi(app.api);

  /** The host record the terminal needs, from the shell's cache or a fetch. */
  async function findHost(hostId: number): Promise<PluginHostRecord | null> {
    const cached = app.getHost(hostId);
    if (cached) return cached;
    const hosts = await app.listHosts().catch(() => []);
    return hosts.find((host) => Number(host.id) === hostId) ?? null;
  }

  /** Hosts by id, from the shell's cache, fetching the list only if needed. */
  async function hostsFor(ids: number[]): Promise<Map<number, HostInfo>> {
    const hosts = new Map<number, HostInfo>();
    const add = (host: PluginHostRecord) =>
      hosts.set(Number(host.id), { ...host, id: Number(host.id) });
    for (const id of ids) {
      const cached = app.getHost(id);
      if (cached) add(cached);
    }
    if (ids.some((id) => !hosts.has(id))) {
      for (const host of await app.listHosts().catch(() => [])) add(host);
    }
    return hosts;
  }

  /** The SSH Terminal plugin's actions, aimed at one host. */
  const terminalFor = (host: PluginHostRecord): TerminalBridge => ({
    open: (options) => app.invokeAction("terminal.open", host, options),
    listSessions: async () => {
      const sessions = await app.invokeAction("terminal.listSessions");
      return Array.isArray(sessions) ? (sessions as TerminalSession[]) : [];
    },
    sendToSession: (sessionId, text, options) =>
      app.invokeAction("terminal.sendToSession", sessionId, text, options),
  });

  async function open(project: Project): Promise<void> {
    const host = await findHost(project.hostId);
    if (!host) return void toast.error(app.t("panel.hostMissing"));
    const result = await openProject(project, terminalFor(host));
    if (!result.ok) {
      toast.error(app.t(`open.${result.reason}`, { name: project.name }));
      if (result.reason === "terminal") return;
    }
    await api.markOpened(project.id).catch(() => {});
  }

  // Every enabled project in the command palette, recently opened first.
  app.registerPaletteGroup({
    id: "projects",
    titleKey: "nav.projects",
    order: 30,
    load: async (): Promise<PaletteItem[]> => {
      if (!(await app.hasPermission("use"))) return [];
      const projects = await api.list().catch(() => [] as Project[]);
      const hosts = await hostsFor(projects.map((project) => project.hostId));
      return sortProjects(
        projects.filter((project) => project.enabled),
        "recent",
        hosts,
      ).map((project) => ({
        id: String(project.id),
        title: project.name,
        description: `${hostLabel(hosts.get(project.hostId))}:${project.path}`,
        keywords: project.tags,
        icon: FolderGit2,
        hint: app.t("palette.hint"),
        run: () => void open(project),
      }));
    },
  });

  app.registerRailItem({
    id: PANEL_ID,
    icon: FolderGit2,
    titleKey: "nav.projects",
    permission: "use",
  });
  app.registerPanel(PANEL_ID, ({ active }: PanelProps) => (
    <ProjectsPanel active={active} onOpen={open} />
  ));
}
