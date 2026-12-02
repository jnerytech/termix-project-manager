import type { HostInfo, Project } from "./types";

/** The tag filter entry for projects without tags. */
export const NO_TAGS = "\u0000no-tags";

/** How a host reads in the list: its name, else user@address. */
export function hostLabel(host: HostInfo | undefined): string {
  if (!host) return "";
  if (host.name && host.name.trim()) return host.name;
  return host.username ? `${host.username}@${host.ip ?? ""}` : (host.ip ?? "");
}

/** Every tag in use, sorted case-insensitively, first spelling kept. */
export function allTags(projects: Project[]): string[] {
  const byKey = new Map<string, string>();
  for (const project of projects) {
    for (const tag of project.tags) {
      const key = tag.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, tag);
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

export interface ProjectFilter {
  /** Matched against name, path, host label and tags, case-insensitively. */
  query: string;
  /** A project matches when it has any of these (OR). NO_TAGS for untagged. */
  tags: string[];
  showDisabled: boolean;
}

export function filterProjects(
  projects: Project[],
  filter: ProjectFilter,
  hosts: Map<number, HostInfo>,
): Project[] {
  const query = filter.query.trim().toLowerCase();
  const wanted = new Set(filter.tags.map((tag) => tag.toLowerCase()));
  const wantUntagged = filter.tags.includes(NO_TAGS);
  return projects.filter((project) => {
    if (!project.enabled && !filter.showDisabled) return false;
    if (wanted.size > 0) {
      const tagged = project.tags.some((tag) => wanted.has(tag.toLowerCase()));
      const untagged = wantUntagged && project.tags.length === 0;
      if (!tagged && !untagged) return false;
    }
    if (!query) return true;
    const haystack = [
      project.name,
      project.path,
      hostLabel(hosts.get(project.hostId)),
      ...project.tags,
    ]
      .join("\n")
      .toLowerCase();
    return haystack.includes(query);
  });
}

/** A heading in the grouped views and the projects under it. */
export interface ProjectGroup {
  key: string;
  /** The tag or host label; null for untagged projects or a host now gone. */
  label: string | null;
  projects: Project[];
}

export const GROUPINGS = ["none", "tag", "host"] as const;
export type GroupBy = (typeof GROUPINGS)[number];

/**
 * The stored grouping. Version 1.0 kept a groupByTag switch instead, so a
 * true there still means tag.
 */
export function readGroupBy(values: Record<string, unknown>): GroupBy {
  if (GROUPINGS.includes(values.groupBy as GroupBy)) {
    return values.groupBy as GroupBy;
  }
  return values.groupByTag === true ? "tag" : "none";
}

/**
 * One group per tag, a project in each of its tags, then the untagged ones.
 * Keeps the order the projects came in within each group.
 */
export function groupByTag(projects: Project[]): ProjectGroup[] {
  const groups: ProjectGroup[] = allTags(projects).map((tag) => ({
    key: `tag:${tag.toLowerCase()}`,
    label: tag,
    projects: projects.filter((project) =>
      project.tags.some((own) => own.toLowerCase() === tag.toLowerCase()),
    ),
  }));
  const untagged = projects.filter((project) => project.tags.length === 0);
  return untagged.length > 0
    ? [...groups, { key: "tag:", label: null, projects: untagged }]
    : groups;
}

/**
 * One group per host, sorted by the host's label, then the projects whose
 * host is gone. Keeps the order the projects came in within each group.
 */
export function groupByHost(
  projects: Project[],
  hosts: Map<number, HostInfo>,
): ProjectGroup[] {
  const byHost = new Map<number, Project[]>();
  const orphans: Project[] = [];
  for (const project of projects) {
    if (!hosts.has(project.hostId)) {
      orphans.push(project);
      continue;
    }
    const list = byHost.get(project.hostId) ?? [];
    list.push(project);
    byHost.set(project.hostId, list);
  }
  const groups: ProjectGroup[] = [...byHost.entries()]
    .map(([hostId, list]) => ({
      key: `host:${hostId}`,
      label: hostLabel(hosts.get(hostId)),
      projects: list,
    }))
    .sort((a, b) => byText(a.label, b.label));
  return orphans.length > 0
    ? [...groups, { key: "host:", label: null, projects: orphans }]
    : groups;
}

/** "a, b ,, c" → ["a", "b", "c"]. The server dedupes and checks lengths. */
export function parseTagInput(text: string): string[] {
  return text
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export const SORTS = ["saved", "name", "path", "recent"] as const;
export type SortBy = (typeof SORTS)[number];

/** A stored preference as a sort, falling back to name. */
export function readSort(value: unknown): SortBy {
  return SORTS.includes(value as SortBy) ? (value as SortBy) : "name";
}

const byText = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

/**
 * saved: the order they were saved in. name: alphabetical. path: by host,
 * then folder. recent: last opened first, never opened last (by name).
 */
export function sortProjects(
  projects: Project[],
  sortBy: SortBy,
  hosts: Map<number, HostInfo>,
): Project[] {
  const list = [...projects];
  switch (sortBy) {
    case "saved":
      return list.sort((a, b) => a.id - b.id);
    case "name":
      return list.sort((a, b) => byText(a.name, b.name) || a.id - b.id);
    case "path":
      return list.sort(
        (a, b) =>
          byText(
            hostLabel(hosts.get(a.hostId)),
            hostLabel(hosts.get(b.hostId)),
          ) ||
          byText(a.path, b.path) ||
          a.id - b.id,
      );
    case "recent":
      return list.sort((a, b) => {
        if (a.lastOpenedAt && b.lastOpenedAt) {
          return (
            b.lastOpenedAt.localeCompare(a.lastOpenedAt) ||
            byText(a.name, b.name)
          );
        }
        if (a.lastOpenedAt) return -1;
        if (b.lastOpenedAt) return 1;
        return byText(a.name, b.name);
      });
  }
}

/** A host in the panel's first level and how many projects it has. */
export interface HostSummary {
  host: HostInfo;
  /** Enabled projects on the host. */
  count: number;
}

/**
 * Every host, sorted by label, with its count of enabled projects. A query
 * keeps hosts whose label, address or user matches, or that have an enabled
 * project whose name, folder or tags match, so typing a project's name finds
 * the host it lives on.
 */
export function hostSummaries(
  projects: Project[],
  hosts: HostInfo[],
  query = "",
): HostSummary[] {
  const needle = query.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(needle);
  return hosts
    .map((host) => {
      const own = projects.filter(
        (project) => project.hostId === host.id && project.enabled,
      );
      return { host, own };
    })
    .filter(
      ({ host, own }) =>
        !needle ||
        [hostLabel(host), host.ip ?? "", host.username ?? ""].some(matches) ||
        own.some((project) =>
          [project.name, project.path, ...project.tags].some(matches),
        ),
    )
    .map(({ host, own }) => ({ host, count: own.length }))
    .sort((a, b) => byText(hostLabel(a.host), hostLabel(b.host)));
}
