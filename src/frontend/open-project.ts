/**
 * Opening a project: a new terminal tab on its host, in its folder, then its
 * command. Kept free of React and of the app object so it can be tested with
 * a fake terminal.
 */

/** A session as the SSH Terminal plugin's terminal.listSessions reports it. */
export interface TerminalSession {
  id: string;
  hostId: number | string | null;
  connected?: boolean;
}

/** The SSH Terminal plugin's actions this plugin calls. */
export interface TerminalBridge {
  open: (options: { path?: string; label: string }) => Promise<unknown>;
  listSessions: () => Promise<TerminalSession[]>;
  sendToSession: (
    sessionId: string,
    text: string,
    options: { run: boolean },
  ) => Promise<unknown>;
}

export interface OpenTarget {
  hostId: number;
  name: string;
  path: string;
  command: string | null;
}

/**
 * `reason` is on both branches so callers can read it without narrowing: the
 * SDK's tsconfig is not strict, where `!result.ok` would not narrow.
 */
export type OpenResult =
  | { ok: true; reason?: undefined }
  | { ok: false; reason: "terminal" | "timeout" | "send" };

export interface OpenOptions {
  /** How long to wait for the new session to connect. */
  timeoutMs?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/** One shell word, single quoted: '…' with each ' written as '\''. */
export function shellQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

/**
 * The cd for a project folder. A leading ~ stays outside the quotes so the
 * shell still expands it; everything after it is quoted.
 */
export function cdCommand(path: string): string {
  if (path === "~") return "cd ~";
  if (path.startsWith("~/")) {
    const rest = path.slice(2);
    return rest ? `cd ~/${shellQuote(rest)}` : "cd ~";
  }
  return `cd ${shellQuote(path)}`;
}

/** The line typed into the new terminal: the cd, then the command if any. */
export function startLine(path: string, command: string | null): string {
  const cd = cdCommand(path);
  return command ? `${cd} && ${command}` : cd;
}

/**
 * Whether the terminal's own initialPath can do the cd. It quotes the whole
 * path, so a ~ would not expand, and it cannot run a command after.
 */
export function terminalCanCd(target: OpenTarget): boolean {
  return !target.command && target.path.startsWith("/");
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Opens a terminal for the project.
 *
 * With an absolute path and no command, the terminal plugin does the cd
 * itself. Otherwise the tab opens in the home folder and, once its session
 * connects, the cd and the command are typed as one line. If it does not
 * connect within the timeout nothing is typed: the tab stays open and the
 * caller says so.
 */
export async function openProject(
  target: OpenTarget,
  terminal: TerminalBridge,
  options: OpenOptions = {},
): Promise<OpenResult> {
  const {
    timeoutMs = 20_000,
    pollMs = 250,
    sleep = defaultSleep,
    now = Date.now,
  } = options;

  if (terminalCanCd(target)) {
    try {
      await terminal.open({ path: target.path, label: target.name });
      return { ok: true };
    } catch {
      return { ok: false, reason: "terminal" };
    }
  }

  // Sessions already open, so the new one can be told apart.
  const before = new Set(
    (await terminal.listSessions().catch(() => [])).map((s) => s.id),
  );
  try {
    await terminal.open({ label: target.name });
  } catch {
    return { ok: false, reason: "terminal" };
  }

  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    const sessions = await terminal.listSessions().catch(() => []);
    const fresh = sessions.find(
      (session) =>
        !before.has(session.id) &&
        Number(session.hostId) === target.hostId &&
        session.connected === true,
    );
    if (fresh) {
      const sent = await terminal
        .sendToSession(fresh.id, startLine(target.path, target.command), {
          run: true,
        })
        .catch(() => false);
      return sent === false ? { ok: false, reason: "send" } : { ok: true };
    }
    await sleep(pollMs);
  }
  return { ok: false, reason: "timeout" };
}
