import type { PluginApiClient } from "@termix-ssh/plugin-sdk/frontend";
import type { Project, ProjectInput } from "./types";

/**
 * The project routes, through the plugin's own client. Paths are relative
 * to /plugin-api/project-manager/, which the client already points at.
 */
export function createProjectsApi(api: PluginApiClient) {
  const data = async <T>(request: Promise<{ data: T }>) => (await request).data;

  return {
    list: async () =>
      (await data(api.get<{ projects: Project[] }>("/projects"))).projects,
    create: (input: ProjectInput) =>
      data(api.post<Project>("/projects", input)),
    update: (id: number, patch: Partial<ProjectInput>) =>
      data(api.patch<Project>(`/projects/${id}`, patch)),
    remove: async (id: number) => {
      await api.delete(`/projects/${id}`);
    },
    markOpened: (id: number) =>
      data(api.post<Project>(`/projects/${id}/opened`)),
  };
}

export type ProjectsApi = ReturnType<typeof createProjectsApi>;
