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
  open: (options: { label: string }) => Promise<unknown>;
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

/**
 * The line typed into the new terminal: the cd, a clear so the screen ends up
 * empty with the prompt already in the folder (the typed line and the login
 * banner go with it), then the command if any. Each step runs only when the
 * one before it worked.
 */
export function startLine(path: string, command: string | null): string {
  const line = `${cdCommand(path)} && clear`;
  return command ? `${line} && ${command}` : line;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Opens a terminal for the project.
 *
 * The tab opens in the home folder and, once its session connects, the cd,
 * a clear and the command are typed as one line. The terminal's own
 * initialPath is not used: it types a cd that stays on screen, quotes a ~ so
 * it does not expand, and runs no command. If the session does not connect
 * within the timeout nothing is typed: the tab stays open and the caller
 * says so.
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

  // Sessions already open, so the new one can be told apart.
  const before = new Set(
    (await terminal.listSessions().catch(() => [])).map((s) => s.id),
  );
  try {
    await terminal.open({ label: target.name });
  } catch {
    return { ok: false, reason: "terminal" };
  }

  // Sessions in other frames come through the terminal plugin's hub, which
  // publishes a session once, before it connects, and never says when it
  // does: `connected` stays unset there. So any new session on the host that
  // is not reported as disconnected is taken, and the send itself tells
  // whether it is live: sendToSession checks the live connection and answers
  // false until then, so it is tried again until the deadline.
  const line = startLine(target.path, target.command);
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    const sessions = await terminal.listSessions().catch(() => []);
    const fresh = sessions.find(
      (session) =>
        !before.has(session.id) &&
        Number(session.hostId) === target.hostId &&
        session.connected !== false,
    );
    if (fresh) {
      let sent: unknown;
      try {
        sent = await terminal.sendToSession(fresh.id, line, { run: true });
      } catch {
        return { ok: false, reason: "send" };
      }
      if (sent !== false) return { ok: true };
    }
    await sleep(pollMs);
  }
  return { ok: false, reason: "timeout" };
}
