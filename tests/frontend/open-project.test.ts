import { describe, expect, it, vi } from "vitest";
import {
  cdCommand,
  openProject,
  shellQuote,
  startLine,
  type OpenTarget,
  type TerminalBridge,
  type TerminalSession,
} from "../../src/frontend/open-project";

const target = (over: Partial<OpenTarget> = {}): OpenTarget => ({
  hostId: 7,
  name: "api",
  path: "/home/dev/repos/api",
  command: null,
  ...over,
});

/**
 * A terminal whose list of sessions changes on each poll: `polls[n]` is what
 * the n-th listSessions answers (the last one repeats).
 */
function fakeTerminal(polls: TerminalSession[][], sendResult: unknown = true) {
  let call = 0;
  const bridge = {
    open: vi.fn(async () => undefined),
    listSessions: vi.fn(async () => polls[Math.min(call++, polls.length - 1)]),
    sendToSession: vi.fn(async () => sendResult),
  } satisfies TerminalBridge;
  return bridge;
}

/** A clock that moves on only when the code sleeps. */
function fakeClock() {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
}

describe("shellQuote and cdCommand", () => {
  it("quotes a path as one word, quotes included", () => {
    expect(shellQuote("/a b/it's")).toBe(`'/a b/it'\\''s'`);
    expect(cdCommand("/srv/my app")).toBe("cd '/srv/my app'");
  });

  it("leaves ~ outside the quotes so the shell expands it", () => {
    expect(cdCommand("~")).toBe("cd ~");
    expect(cdCommand("~/")).toBe("cd ~");
    expect(cdCommand("~/repos/my app")).toBe("cd ~/'repos/my app'");
  });

  it("can't be broken out of with $() or ;", () => {
    expect(cdCommand("/tmp/$(reboot);x")).toBe("cd '/tmp/$(reboot);x'");
  });

  it("clears the screen and runs the command only when the cd worked", () => {
    expect(startLine("/srv/api", "claude")).toBe(
      "cd '/srv/api' && clear && claude",
    );
    expect(startLine("/srv/api", null)).toBe("cd '/srv/api' && clear");
  });
});

describe("openProject", () => {
  it("types the cd and a clear itself for an absolute path with no command", async () => {
    const terminal = fakeTerminal([
      [],
      [{ id: "s1", hostId: 7, connected: true }],
    ]);
    expect(await openProject(target(), terminal, fakeClock())).toEqual({
      ok: true,
    });
    // No path: the terminal's own cd would stay on screen.
    expect(terminal.open).toHaveBeenCalledWith({ label: "api" });
    expect(terminal.sendToSession).toHaveBeenCalledWith(
      "s1",
      "cd '/home/dev/repos/api' && clear",
      { run: true },
    );
  });

  it("waits for the new session to connect, then sends the cd and the command", async () => {
    const old = { id: "old", hostId: 7, connected: true };
    const terminal = fakeTerminal([
      [old], // before opening
      [old, { id: "new", hostId: 7, connected: false }],
      [old, { id: "new", hostId: 7, connected: true }],
    ]);
    const result = await openProject(
      target({ command: "claude" }),
      terminal,
      fakeClock(),
    );
    expect(result).toEqual({ ok: true });
    expect(terminal.open).toHaveBeenCalledWith({ label: "api" });
    expect(terminal.sendToSession).toHaveBeenCalledTimes(1);
    expect(terminal.sendToSession).toHaveBeenCalledWith(
      "new",
      "cd '/home/dev/repos/api' && clear && claude",
      { run: true },
    );
  });

  it("types the cd itself for a ~ path, even without a command", async () => {
    const terminal = fakeTerminal([
      [],
      [{ id: "s1", hostId: "7", connected: true }],
    ]);
    await openProject(target({ path: "~/repos/api" }), terminal, fakeClock());
    expect(terminal.open).toHaveBeenCalledWith({ label: "api" });
    expect(terminal.sendToSession).toHaveBeenCalledWith(
      "s1",
      "cd ~/'repos/api' && clear",
      { run: true },
    );
  });

  it("ignores sessions on other hosts and sessions that were already open", async () => {
    const terminal = fakeTerminal([
      [{ id: "mine-before", hostId: 7, connected: true }],
      [
        { id: "mine-before", hostId: 7, connected: true },
        { id: "other-host", hostId: 8, connected: true },
      ],
    ]);
    const result = await openProject(target({ command: "claude" }), terminal, {
      ...fakeClock(),
      timeoutMs: 1000,
    });
    expect(result).toEqual({ ok: false, reason: "timeout" });
    expect(terminal.sendToSession).not.toHaveBeenCalled();
  });

  it("sends nothing when the session never connects (no fallback)", async () => {
    const terminal = fakeTerminal([
      [],
      [{ id: "new", hostId: 7, connected: false }],
    ]);
    const result = await openProject(target({ command: "claude" }), terminal, {
      ...fakeClock(),
      timeoutMs: 5000,
    });
    expect(result).toEqual({ ok: false, reason: "timeout" });
    expect(terminal.sendToSession).not.toHaveBeenCalled();
    expect(terminal.open).toHaveBeenCalledTimes(1);
  });

  it("reports when the terminal plugin can't open a tab", async () => {
    const terminal = fakeTerminal([[]]);
    terminal.open.mockRejectedValue(new Error("no such action"));
    expect(await openProject(target(), terminal)).toEqual({
      ok: false,
      reason: "terminal",
    });
    expect(
      await openProject(target({ command: "x" }), terminal, fakeClock()),
    ).toEqual({ ok: false, reason: "terminal" });
  });

  it("takes a session from another frame, which never reports connected", async () => {
    // The terminal plugin's hub publishes a session before it connects and
    // never updates it, so `connected` is missing; the send answers false
    // until the session is live.
    const terminal = fakeTerminal([[], [{ id: "tab", hostId: 7 }]]);
    terminal.sendToSession
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    expect(
      await openProject(target({ command: "claude" }), terminal, fakeClock()),
    ).toEqual({ ok: true });
    expect(terminal.sendToSession).toHaveBeenCalledTimes(3);
    expect(terminal.sendToSession).toHaveBeenLastCalledWith(
      "tab",
      "cd '/home/dev/repos/api' && clear && claude",
      { run: true },
    );
  });

  it("times out when the session never takes the input", async () => {
    const terminal = fakeTerminal([[], [{ id: "tab", hostId: 7 }]], false);
    expect(
      await openProject(target(), terminal, {
        ...fakeClock(),
        timeoutMs: 1000,
      }),
    ).toEqual({ ok: false, reason: "timeout" });
    expect(terminal.sendToSession.mock.calls.length).toBeGreaterThan(1);
  });

  it("reports when sending to the session fails", async () => {
    const terminal = fakeTerminal([[], [{ id: "new", hostId: 7 }]]);
    terminal.sendToSession.mockRejectedValue(new Error("gone"));
    expect(
      await openProject(target({ command: "claude" }), terminal, fakeClock()),
    ).toEqual({ ok: false, reason: "send" });
  });
});
