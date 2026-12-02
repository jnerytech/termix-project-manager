/** A saved project as the routes return it. */
export interface Project {
  id: number;
  userId: string;
  hostId: number;
  name: string;
  path: string;
  tags: string[];
  command: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
}

/** What the dialog sends to create a project or change one. */
export interface ProjectInput {
  hostId: number;
  name: string;
  path: string;
  tags: string[];
  command: string | null;
  enabled?: boolean;
}

/** The parts of a Termix host the panel shows. */
export interface HostInfo {
  id: number;
  name?: string | null;
  ip?: string;
  username?: string;
}

/** The text an API error carries, or "". */
export function errorMessage(error: unknown): string {
  const data = (error as { response?: { data?: { error?: unknown } } })
    ?.response?.data;
  return typeof data?.error === "string" ? data.error : "";
}
