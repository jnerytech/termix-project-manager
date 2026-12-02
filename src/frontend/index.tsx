import { FolderGit2 } from "lucide-react";
import { toast } from "sonner";
import type {
  PanelProps,
  PluginHostRecord,
  TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import { ProjectsPanel } from "./ProjectsPanel";
import { createProjectsApi } from "./projects-api";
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

  async function openProject(project: Project): Promise<void> {
    const host = await findHost(project.hostId);
    if (!host) return void toast.error(app.t("panel.hostMissing"));
    try {
      await app.invokeAction("terminal.open", host, {
        path: project.path,
        label: project.name,
      });
    } catch {
      return void toast.error(app.t("open.terminalUnavailable"));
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
    <ProjectsPanel active={active} onOpen={openProject} />
  ));
}
