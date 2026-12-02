import { FolderGit2 } from "lucide-react";
import {
  useTranslation,
  type PanelProps,
  type TermixApp,
} from "@termix-ssh/plugin-sdk/frontend";
import { EmptyState } from "@termix-ssh/plugin-sdk/ui";

const PANEL_ID = "projects";

function ProjectsPanel(_props: PanelProps) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={FolderGit2}
      title={t("panel.empty")}
      hint={t("panel.emptyHint")}
    />
  );
}

export function activate(app: TermixApp): void {
  app.registerRailItem({
    id: PANEL_ID,
    icon: FolderGit2,
    titleKey: "nav.projects",
    permission: "use",
  });
  app.registerPanel(PANEL_ID, ProjectsPanel);
}
