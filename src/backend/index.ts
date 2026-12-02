import type { Router } from "express";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { projects } from "./tables.js";
import { createProjectRepository } from "./repository.js";
import { registerRoutes } from "./routes.js";

export async function activate(ctx: PluginContext) {
  const table = await ctx.db.define(projects);
  registerRoutes(
    ctx.http.router<Router>(),
    ctx,
    createProjectRepository(ctx.db, table),
  );
}

export async function deactivate() {
  // Everything registered through ctx is disposed by core.
}
