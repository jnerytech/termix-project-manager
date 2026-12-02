import type { Request, Response, Router } from "express";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import type { ProjectRepository } from "./repository.js";
import { checkNewProject, checkProjectPatch, failed } from "./validation.js";

/** A positive integer id from the URL, or null. */
function idParam(req: Request): number | null {
  const raw = String(req.params.id ?? "");
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function registerRoutes(
  router: Router,
  ctx: PluginContext,
  repo: ProjectRepository,
): void {
  router.use(ctx.rbac.require("use") as never);

  const actor = () => ctx.currentActor() as string;

  /** A project may only point at a host the user can open a terminal on. */
  const canConnect = async (hostId: number) =>
    (await ctx.hosts.checkAccess(hostId, "connect")).hasAccess;

  /**
   * @openapi
   * /plugin-api/project-manager/projects:
   *   get:
   *     summary: List the signed-in user's projects
   *     tags:
   *       - Project Manager
   *     responses:
   *       200:
   *         description: The user's projects, in the order they were saved
   */
  router.get("/projects", async (_req: Request, res: Response) => {
    res.json({ projects: await repo.list(actor()) });
  });

  /**
   * @openapi
   * /plugin-api/project-manager/projects:
   *   post:
   *     summary: Save a project for the signed-in user
   *     tags:
   *       - Project Manager
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [hostId, name, path]
   *             properties:
   *               hostId:
   *                 type: integer
   *               name:
   *                 type: string
   *               path:
   *                 type: string
   *                 description: Absolute, or under the home folder (~/...)
   *               tags:
   *                 type: array
   *                 items:
   *                   type: string
   *               command:
   *                 type: string
   *                 nullable: true
   *                 description: One line run in the folder after the cd
   *               enabled:
   *                 type: boolean
   *     responses:
   *       201:
   *         description: The saved project
   *       400:
   *         description: A field is missing or invalid
   *       403:
   *         description: The user cannot connect to that host
   */
  router.post("/projects", async (req: Request, res: Response) => {
    const checked = checkNewProject(req.body);
    if (failed(checked)) return res.status(400).json({ error: checked.error });
    if (!(await canConnect(checked.value.hostId))) {
      return res.status(403).json({ error: "no access to that host" });
    }
    res.status(201).json(await repo.create(actor(), checked.value));
  });

  /**
   * @openapi
   * /plugin-api/project-manager/projects/{id}:
   *   patch:
   *     summary: Change some fields of one of the user's projects
   *     tags:
   *       - Project Manager
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: integer
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             description: Any of hostId, name, path, tags, command, enabled
   *     responses:
   *       200:
   *         description: The changed project
   *       400:
   *         description: A field is invalid, unknown, or nothing was sent
   *       403:
   *         description: The user cannot connect to the new host
   *       404:
   *         description: The user has no such project
   */
  router.patch("/projects/:id", async (req: Request, res: Response) => {
    const id = idParam(req);
    if (id === null) return res.status(404).json({ error: "not found" });
    const checked = checkProjectPatch(req.body);
    if (failed(checked)) return res.status(400).json({ error: checked.error });
    if (
      checked.value.hostId !== undefined &&
      !(await canConnect(checked.value.hostId))
    ) {
      return res.status(403).json({ error: "no access to that host" });
    }
    const updated = await repo.update(actor(), id, checked.value);
    if (!updated) return res.status(404).json({ error: "not found" });
    res.json(updated);
  });

  /**
   * @openapi
   * /plugin-api/project-manager/projects/{id}:
   *   delete:
   *     summary: Delete one of the user's projects
   *     tags:
   *       - Project Manager
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: integer
   *     responses:
   *       204:
   *         description: Deleted
   *       404:
   *         description: The user has no such project
   */
  router.delete("/projects/:id", async (req: Request, res: Response) => {
    const id = idParam(req);
    if (id === null || !(await repo.remove(actor(), id))) {
      return res.status(404).json({ error: "not found" });
    }
    res.status(204).end();
  });

  /**
   * @openapi
   * /plugin-api/project-manager/projects/{id}/opened:
   *   post:
   *     summary: Record that the user opened a project, for the Recent sort
   *     tags:
   *       - Project Manager
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: integer
   *     responses:
   *       200:
   *         description: The project with its new lastOpenedAt
   *       404:
   *         description: The user has no such project
   */
  router.post("/projects/:id/opened", async (req: Request, res: Response) => {
    const id = idParam(req);
    const opened = id === null ? null : await repo.markOpened(actor(), id);
    if (!opened) return res.status(404).json({ error: "not found" });
    res.json(opened);
  });
}
