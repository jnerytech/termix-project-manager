import { FolderGit2 } from "lucide-react";
import { toast } from "sonner";
import type {
  PanelProps,
  PluginHostRecord,
  TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import { ProjectsPanel } from "./ProjectsPanel";
import { createProjectsApi } from "./projects-api";
import {
  openProject,
  type TerminalBridge,
  type TerminalSession,
} from "./open-project";
import type { Project } from "./types";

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
