import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Check,
  Eye,
  EyeOff,
  FolderGit2,
  List,
  Pencil,
  Power,
  PowerOff,
  Server,
  Tags,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  useHosts,
  usePluginApi,
  useSettings,
  useTranslation,
} from "@termix-ssh/plugin-sdk/frontend";
import {
  BackButton,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  GroupHeading,
  ListBadge,
  ListRow,
  ListRowAction,
  LoadingState,
  PanelList,
  PanelToolbar,
  ToolbarSelect,
  useConfirm,
} from "@termix-ssh/plugin-sdk/ui";
import { ProjectDialog } from "./ProjectDialog";
import { createProjectsApi } from "./projects-api";
import {
  allTags,
  filterProjects,
  GROUPINGS,
  groupByHost,
  groupByTag,
  hostLabel,
  hostSummaries,
  NO_TAGS,
  readGroupBy,
  readSort,
  SORTS,
  sortProjects,
  type GroupBy,
  type ProjectGroup,
  type SortBy,
} from "./filtering";

import {
  errorMessage,
  type HostInfo,
  type Project,
  type ProjectInput,
} from "./types";

const GROUP_ICONS: Record<GroupBy, LucideIcon> = {
  none: List,
  tag: Tags,
  host: Server,
};

/** The panel's first level lists hosts; then all projects or one host's. */
type Scope = "hosts" | "all" | number;

function TagChip({
  label,
  on,
  onToggle,
}: {
  label: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={`border px-1.5 py-0.5 text-[11px] leading-none transition-colors ${
        on
          ? "border-primary bg-primary/15 text-foreground"
          : "border-border text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function ProjectRow({
  project,
  host,
  stripe,
  onOpen,
  onEdit,
  onToggle,
  onDelete,
}: {
  project: Project;
  host: HostInfo | undefined;
  stripe: number;
  onOpen: () => void;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ListRow
      stripe={stripe}
      tone="muted"
      dimmed={!project.enabled}
      icon={<FolderGit2 />}
      title={project.name}
      onClick={onOpen}
      meta={
        <span className="font-mono">
          {host ? hostLabel(host) : t("panel.hostMissing")}:{project.path}
        </span>
      }
      badges={
        <>
          {project.command && (
            <ListBadge tone="brand">
              <span className="font-mono normal-case">{project.command}</span>
            </ListBadge>
          )}
          {project.tags.map((tag) => (
            <ListBadge key={tag}>{tag}</ListBadge>
          ))}
        </>
      }
      actions={
        <>
          <ListRowAction label={t("panel.edit")} onClick={onEdit}>
            <Pencil />
          </ListRowAction>
          <ListRowAction
            label={t(project.enabled ? "panel.disable" : "panel.enable")}
            onClick={onToggle}
          >
            {project.enabled ? <PowerOff /> : <Power />}
          </ListRowAction>
          <ListRowAction
            label={t("panel.delete")}
            tone="destructive"
            onClick={onDelete}
          >
            <Trash2 />
          </ListRowAction>
        </>
      }
    />
  );
}

export function ProjectsPanel({
  active,
  onOpen,
}: {
  active?: boolean;
  /** Opens a terminal for the project on its host. */
  onOpen: (project: Project) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const pluginApi = usePluginApi();
  const api = useMemo(() => createProjectsApi(pluginApi), [pluginApi]);
  const { hosts: allHosts } = useHosts();
  const confirm = useConfirm();

  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [showDisabled, setShowDisabled] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [creating, setCreating] = useState(false);
  const [scope, setScope] = useState<Scope>("hosts");
  const loadedOnce = useRef(false);

  // Each level starts with its own empty search and no tag picked.
  const goTo = (next: Scope) => {
    setScope(next);
    setQuery("");
    setTagFilter([]);
  };

  // Sort and grouping are kept in the user's settings, so they follow them.
  const settings = useSettings("user");
  const sortBy = readSort(settings.values.sortBy);
  const storedGroupBy = readGroupBy(settings.values);
  // Inside one host, grouping by host would be a single heading.
  const oneHost = typeof scope === "number";
  const groupBy: GroupBy =
    oneHost && storedGroupBy === "host" ? "none" : storedGroupBy;
  const savePreference = (key: string, value: unknown) =>
    void settings
      .save({ ...settings.values, [key]: value })
      .catch(() => toast.error(t("panel.preferenceFailed")));

  // Only hosts a terminal can open on.
  const hosts = useMemo<HostInfo[]>(
    () =>
      allHosts
        .filter((host) => host.enableSsh !== false)
        .map((host) => ({
          id: Number(host.id),
          name: host.name,
          ip: host.ip,
          username: host.username,
        })),
    [allHosts],
  );
  const hostsById = useMemo(
    () => new Map(hosts.map((host) => [host.id, host])),
    [hosts],
  );

  const load = useCallback(async () => {
    try {
      setProjects(await api.list());
    } catch (error) {
      toast.error(errorMessage(error) || t("panel.loadFailed"));
    }
  }, [api, t]);

  // Reload each time the panel is shown; the spinner only on the first load.
  useEffect(() => {
    if (!active) return;
    const first = !loadedOnce.current;
    loadedOnce.current = true;
    void load().finally(() => first && setLoading(false));
  }, [active, load]);

  const scoped = useMemo(
    () =>
      typeof scope === "number"
        ? projects.filter((project) => project.hostId === scope)
        : projects,
    [projects, scope],
  );
  const tags = useMemo(() => allTags(scoped), [scoped]);
  const disabledCount = scoped.filter((project) => !project.enabled).length;
  const visible = sortProjects(
    filterProjects(scoped, { query, tags: tagFilter, showDisabled }, hostsById),
    sortBy,
    hostsById,
  );

  const toggleTag = (tag: string) =>
    setTagFilter((current) =>
      current.includes(tag)
        ? current.filter((own) => own !== tag)
        : [...current, tag],
    );

  async function save(input: ProjectInput) {
    if (editing) {
      await api.update(editing.id, input);
      toast.success(t("panel.updated"));
    } else {
      await api.create(input);
      toast.success(t("panel.created"));
    }
    await load();
  }

  async function run(action: () => Promise<unknown>, failKey: string) {
    try {
      await action();
      await load();
    } catch (error) {
      toast.error(errorMessage(error) || t(failKey));
    }
  }

  async function remove(project: Project) {
    const ok = await confirm({
      title: t("panel.deleteTitle"),
      description: t("panel.deleteDescription", { name: project.name }),
      confirmLabel: t("panel.delete"),
    });
    if (ok) await run(() => api.remove(project.id), "panel.deleteFailed");
  }

  function open(project: Project) {
    if (!hostsById.has(project.hostId)) {
      return void toast.error(t("panel.hostMissing"));
    }
    if (!project.enabled) return void toast.error(t("panel.openDisabled"));
    void Promise.resolve(onOpen(project)).then(() => load());
  }

  const row = (project: Project, stripe: number) => (
    <ProjectRow
      key={project.id}
      project={project}
      host={hostsById.get(project.hostId)}
      stripe={stripe}
      onOpen={() => open(project)}
      onEdit={() => setEditing(project)}
      onToggle={() =>
        void run(
          () => api.update(project.id, { enabled: !project.enabled }),
          "panel.updateFailed",
        )
      }
      onDelete={() => void remove(project)}
    />
  );

  const filtering = query.trim() !== "" || tagFilter.length > 0;
  const GroupIcon = GROUP_ICONS[groupBy];
  const groups: ProjectGroup[] | null =
    groupBy === "tag"
      ? groupByTag(visible)
      : groupBy === "host"
        ? groupByHost(visible, hostsById)
        : null;

  const dialog = (
    <ProjectDialog
      open={creating || editing !== null}
      project={editing}
      hosts={hosts}
      defaultHostId={typeof scope === "number" ? scope : undefined}
      onClose={() => {
        setCreating(false);
        setEditing(null);
      }}
      onSave={save}
    />
  );

  if (scope === "hosts") {
    const summaries = hostSummaries(projects, hosts, query);
    const enabledCount = projects.filter((project) => project.enabled).length;
    const searching = query.trim() !== "";
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PanelToolbar
          search={query}
          onSearchChange={setQuery}
          searchPlaceholder={t("panel.searchHosts")}
          onAdd={() => setCreating(true)}
          addLabel={t("panel.add")}
        />
        <PanelList
          empty={
            loading ? (
              <LoadingState />
            ) : (
              <EmptyState
                icon={Server}
                title={t(searching ? "panel.noHostMatches" : "panel.noHosts")}
              />
            )
          }
        >
          {!loading && !searching && projects.length > 0 && (
            <ListRow
              stripe={0}
              tone="muted"
              icon={<FolderGit2 />}
              title={t("panel.allProjects")}
              onClick={() => goTo("all")}
              badges={<ListBadge>{enabledCount}</ListBadge>}
            />
          )}
          {!loading &&
            summaries.map(({ host, count }, index) => (
              <ListRow
                key={host.id}
                stripe={index + 1}
                tone="muted"
                dimmed={count === 0}
                icon={<Server />}
                title={hostLabel(host)}
                meta={
                  host.ip ? (
                    <span className="font-mono">
                      {host.username ? `${host.username}@` : ""}
                      {host.ip}
                    </span>
                  ) : undefined
                }
                onClick={() => goTo(host.id)}
                badges={<ListBadge>{count}</ListBadge>}
              />
            ))}
        </PanelList>
        {dialog}
      </div>
    );
  }

  const scopeTitle =
    typeof scope === "number"
      ? hostLabel(hostsById.get(scope)) || t("panel.hostMissing")
      : t("panel.allProjects");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-w-0 items-center gap-2 px-3 pt-2">
        <BackButton onClick={() => goTo("hosts")} label={t("panel.back")} />
        <span className="truncate text-sm font-medium">{scopeTitle}</span>
      </div>
      <PanelToolbar
        search={query}
        onSearchChange={setQuery}
        searchPlaceholder={t("panel.search")}
        onAdd={() => setCreating(true)}
        addLabel={t("panel.add")}
        below={
          tags.length > 0 ? (
            <div
              className="flex flex-wrap gap-1"
              role="group"
              aria-label={t("panel.filterByTag")}
            >
              {tags.map((tag) => (
                <TagChip
                  key={tag}
                  label={tag}
                  on={tagFilter.includes(tag)}
                  onToggle={() => toggleTag(tag)}
                />
              ))}
              <TagChip
                label={t("panel.noTags")}
                on={tagFilter.includes(NO_TAGS)}
                onToggle={() => toggleTag(NO_TAGS)}
              />
            </div>
          ) : undefined
        }
      >
        <ToolbarSelect<SortBy>
          value={sortBy}
          onChange={(next) => savePreference("sortBy", next)}
          label={t("panel.sortBy")}
          options={SORTS.map((value) => ({
            value,
            label: t(`settings.sortBy.options.${value}`),
          }))}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              title={t("panel.groupBy")}
              aria-label={t("panel.groupBy")}
            >
              <GroupIcon className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40 text-xs">
            {GROUPINGS.filter((value) => !oneHost || value !== "host").map(
              (value) => {
                const Icon = GROUP_ICONS[value];
                return (
                  <DropdownMenuItem
                    key={value}
                    onClick={() => savePreference("groupBy", value)}
                  >
                    <Icon className="mr-2 size-3.5" />
                    {t(`settings.groupBy.options.${value}`)}
                    {value === groupBy && (
                      <Check className="ml-auto size-3.5" />
                    )}
                  </DropdownMenuItem>
                );
              },
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {disabledCount > 0 && (
          <Button
            variant="outline"
            size="icon"
            onClick={() => setShowDisabled((on) => !on)}
            title={t(
              showDisabled ? "panel.hideDisabled" : "panel.showDisabled",
              {
                count: disabledCount,
              },
            )}
            aria-label={t(
              showDisabled ? "panel.hideDisabled" : "panel.showDisabled",
              { count: disabledCount },
            )}
          >
            {showDisabled ? (
              <EyeOff className="size-3.5" />
            ) : (
              <Eye className="size-3.5" />
            )}
          </Button>
        )}
      </PanelToolbar>

      <PanelList
        empty={
          loading ? (
            <LoadingState />
          ) : (
            <EmptyState
              icon={FolderGit2}
              title={t(filtering ? "panel.noMatches" : "panel.empty")}
              hint={filtering ? undefined : t("panel.emptyHint")}
            />
          )
        }
      >
        {!loading &&
          (groups
            ? groups.map((group) => (
                <div key={group.key}>
                  <GroupHeading
                    title={
                      group.label ??
                      t(
                        groupBy === "host"
                          ? "panel.hostMissing"
                          : "panel.noTags",
                      )
                    }
                    count={group.projects.length}
                  />
                  {group.projects.map(row)}
                </div>
              ))
            : visible.map(row))}
      </PanelList>

      {dialog}
    </div>
  );
}
