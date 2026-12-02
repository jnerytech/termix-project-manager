/**
 * Checks for what a client sends to create or change a project. Pure
 * functions, so the routes stay thin and the rules are tested on their own.
 */

export const LIMITS = {
  name: 120,
  path: 1024,
  command: 1000,
  tag: 40,
  tags: 20,
} as const;

export interface ProjectFields {
  hostId: number;
  name: string;
  path: string;
  tags: string[];
  command: string | null;
  enabled: boolean;
}

export type ProjectPatch = Partial<ProjectFields>;

export interface Failure {
  ok: false;
  error: string;
}

export type Checked<T> = { ok: true; value: T } | Failure;

/**
 * A type predicate rather than `!checked.ok`: the SDK's tsconfig is not
 * strict, and without strictNullChecks a boolean discriminant does not
 * narrow the union.
 */
export const failed = (checked: Checked<unknown>): checked is Failure =>
  !checked.ok;

// Line breaks would end the typed command early; NUL and other control
// characters have no place in a folder name or a command line.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

const fail = (error: string): Failure => ({
  ok: false,
  error,
});

export function checkName(value: unknown): Checked<string> {
  if (typeof value !== "string") return fail("name is required");
  const name = value.trim();
  if (!name) return fail("name is required");
  if (name.length > LIMITS.name) return fail("name is too long");
  if (CONTROL.test(name)) return fail("name has control characters");
  return { ok: true, value: name };
}

/**
 * An absolute POSIX path or one under the home folder (`~`, `~/src`). The
 * terminal types `cd '<path>'`, so a relative path would depend on where the
 * shell happened to start.
 */
export function checkPath(value: unknown): Checked<string> {
  if (typeof value !== "string") return fail("path is required");
  const path = value.trim();
  if (!path) return fail("path is required");
  if (path.length > LIMITS.path) return fail("path is too long");
  if (CONTROL.test(path)) return fail("path has control characters");
  if (!(path.startsWith("/") || path === "~" || path.startsWith("~/"))) {
    return fail("path must start with / or ~/");
  }
  return { ok: true, value: path };
}

export function checkHostId(value: unknown): Checked<number> {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    return fail("hostId must be a positive integer");
  }
  return { ok: true, value };
}

/** Trimmed, without empties or case-insensitive repeats, first spelling kept. */
export function checkTags(value: unknown): Checked<string[]> {
  if (value === undefined || value === null) return { ok: true, value: [] };
  if (!Array.isArray(value)) return fail("tags must be a list of strings");
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") return fail("tags must be a list of strings");
    const tag = raw.trim();
    if (!tag) continue;
    if (tag.length > LIMITS.tag) return fail("a tag is too long");
    if (CONTROL.test(tag)) return fail("a tag has control characters");
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  if (tags.length > LIMITS.tags) return fail("too many tags");
  return { ok: true, value: tags };
}

/** One line typed after the cd. Empty means none. */
export function checkCommand(value: unknown): Checked<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return fail("command must be a string");
  const command = value.trim();
  if (!command) return { ok: true, value: null };
  if (command.length > LIMITS.command) return fail("command is too long");
  if (CONTROL.test(command)) return fail("command must be a single line");
  return { ok: true, value: command };
}

export function checkEnabled(value: unknown): Checked<boolean> {
  if (value === undefined) return { ok: true, value: true };
  if (typeof value !== "boolean") return fail("enabled must be true or false");
  return { ok: true, value };
}

const isObject = (body: unknown): body is Record<string, unknown> =>
  typeof body === "object" && body !== null && !Array.isArray(body);

/** A full project for create: host, name and path are required. */
export function checkNewProject(body: unknown): Checked<ProjectFields> {
  if (!isObject(body)) return fail("a JSON object is required");
  const hostId = checkHostId(body.hostId);
  if (failed(hostId)) return hostId;
  const name = checkName(body.name);
  if (failed(name)) return name;
  const path = checkPath(body.path);
  if (failed(path)) return path;
  const tags = checkTags(body.tags);
  if (failed(tags)) return tags;
  const command = checkCommand(body.command);
  if (failed(command)) return command;
  const enabled = checkEnabled(body.enabled);
  if (failed(enabled)) return enabled;
  return {
    ok: true,
    value: {
      hostId: hostId.value,
      name: name.value,
      path: path.value,
      tags: tags.value,
      command: command.value,
      enabled: enabled.value,
    },
  };
}

const checkers: {
  [K in keyof ProjectFields]: (value: unknown) => Checked<ProjectFields[K]>;
} = {
  hostId: checkHostId,
  name: checkName,
  path: checkPath,
  tags: checkTags,
  command: checkCommand,
  enabled: checkEnabled,
};

/** Only the fields present are checked and returned; unknown keys are refused. */
export function checkProjectPatch(body: unknown): Checked<ProjectPatch> {
  if (!isObject(body)) return fail("a JSON object is required");
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!(key in checkers)) return fail(`unknown field ${key}`);
    const checked = checkers[key as keyof ProjectFields](value);
    if (failed(checked)) return checked;
    patch[key] = checked.value;
  }
  if (Object.keys(patch).length === 0) return fail("nothing to change");
  return { ok: true, value: patch as ProjectPatch };
}
