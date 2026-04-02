import { basename, resolve } from "node:path";
import type { SelectItem } from "@mariozechner/pi-tui";
import type { TuiProjectConfig } from "../config/types.tui.js";
import { createSearchableSelectList } from "./components/selectors.js";

export type TuiProjectEntry = {
  name: string;
  path: string;
};

export type ProjectSwitcherItem = SelectItem & TuiProjectEntry;

function normalizeProjectPath(projectPath: string): string {
  return resolve(projectPath.trim());
}

export function normalizeTuiProjects(projects?: TuiProjectConfig[]): TuiProjectEntry[] {
  return (projects ?? [])
    .map((project) => ({
      name: project.name.trim(),
      path: normalizeProjectPath(project.path),
    }))
    .filter((project) => project.name && project.path);
}

export function buildProjectSwitcherItems(projects?: TuiProjectConfig[]): ProjectSwitcherItem[] {
  return normalizeTuiProjects(projects).map((project) => ({
    value: project.path,
    name: project.name,
    path: project.path,
    label: project.name,
    description: project.path,
    searchText: `${project.name} ${project.path} ${basename(project.path)}`,
  }));
}

export function createProjectSwitcherOverlay(params: {
  projects?: TuiProjectConfig[];
  maxVisible?: number;
}) {
  return createSearchableSelectList(
    buildProjectSwitcherItems(params.projects),
    params.maxVisible ?? 9,
  );
}

export function findActiveProjectName(params: {
  projects?: TuiProjectConfig[];
  cwd: string;
}): string | undefined {
  const normalizedCwd = normalizeProjectPath(params.cwd);
  return normalizeTuiProjects(params.projects).find((project) => project.path === normalizedCwd)
    ?.name;
}
