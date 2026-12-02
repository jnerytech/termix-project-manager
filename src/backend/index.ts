import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { projects } from "./tables.js";

export async function activate(ctx: PluginContext) {
  await ctx.db.define(projects);
}

export async function deactivate() {
  // Everything registered through ctx is disposed by core.
}
