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

export interface TagGroup {
  /** The tag, or null for the projects without one. */
  tag: string | null;
  projects: Project[];
}

/**
 * One group per tag, a project in each of its tags, then the untagged ones.
 * Keeps the order the projects came in within each group.
 */
export function groupByTag(projects: Project[]): TagGroup[] {
  const groups = allTags(projects).map((tag) => ({
    tag,
    projects: projects.filter((project) =>
      project.tags.some((own) => own.toLowerCase() === tag.toLowerCase()),
    ),
  }));
  const untagged = projects.filter((project) => project.tags.length === 0);
  return untagged.length > 0
    ? [...groups, { tag: null, projects: untagged }]
    : groups;
}

/** "a, b ,, c" → ["a", "b", "c"]. The server dedupes and checks lengths. */
export function parseTagInput(text: string): string[] {
  return text
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}
