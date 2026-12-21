import type { FolderRecord, ParcelListType } from './types';

export const MAX_FOLDER_DEPTH = 12;

export interface FlattenedFolderNode {
  folder: FolderRecord;
  depth: number;
  path: string;
}

export interface FolderTreeStats {
  directCounts: Record<string, number>;
  totalCounts: Record<string, number>;
  subfolderCounts: Record<string, number>;
}

function normalizeParentId(parentId: string | null | undefined): string | null {
  return parentId && parentId.length > 0 ? parentId : null;
}

export function getChildFolders(
  folders: FolderRecord[],
  parentId: string | null | undefined,
  listType?: ParcelListType
): FolderRecord[] {
  const targetParent = normalizeParentId(parentId);
  return folders
    .filter((f) => {
      if (listType && f.listType !== listType) return false;
      return normalizeParentId(f.parentId) === targetParent;
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export function getFolderBreadcrumb(
  folders: FolderRecord[],
  folderId: string | null | undefined
): FolderRecord[] {
  if (!folderId) return [];
  const byId = new Map<string, FolderRecord>();
  for (const f of folders) byId.set(f.id, f);

  const trail: FolderRecord[] = [];
  const visited = new Set<string>();
  let currId: string | null = folderId;
  while (currId && !visited.has(currId)) {
    visited.add(currId);
    const node = byId.get(currId);
    if (!node) break;
    trail.unshift(node);
    currId = normalizeParentId(node.parentId);
  }
  return trail;
}

export function getFolderPathString(
  folders: FolderRecord[],
  folderId: string | null | undefined
): string {
  const trail = getFolderBreadcrumb(folders, folderId);
  return trail.map((f) => f.name).join(' / ');
}

export function getFolderDepth(
  folders: FolderRecord[],
  folderId: string | null | undefined
): number {
  return getFolderBreadcrumb(folders, folderId).length;
}

export function getDescendantFolderIds(
  folders: FolderRecord[],
  folderId: string
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const f of folders) {
    const p = normalizeParentId(f.parentId);
    if (!p) continue;
    const list = childrenByParent.get(p);
    if (list) {
      list.push(f.id);
    } else {
      childrenByParent.set(p, [f.id]);
    }
  }

  const descendants = new Set<string>();
  const queue: string[] = [...(childrenByParent.get(folderId) ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (id === folderId || descendants.has(id)) continue;
    descendants.add(id);
    const next = childrenByParent.get(id);
    if (next) {
      for (const childId of next) {
        if (!descendants.has(childId)) queue.push(childId);
      }
    }
  }
  return descendants;
}

function getSubtreeHeight(
  folderId: string,
  childrenByParent: Map<string, FolderRecord[]>,
  visited: Set<string>
): number {
  if (visited.has(folderId)) return 0;
  visited.add(folderId);
  const children = childrenByParent.get(folderId) ?? [];
  let maxChild = 0;
  for (const child of children) {
    const h = 1 + getSubtreeHeight(child.id, childrenByParent, visited);
    if (h > maxChild) maxChild = h;
  }
  return maxChild;
}

export function canMoveFolder(
  folders: FolderRecord[],
  folderId: string,
  targetParentId: string | null | undefined
): { allowed: boolean; reason?: string } {
  const source = folders.find((f) => f.id === folderId);
  if (!source) {
    return { allowed: false, reason: 'Folder not found.' };
  }

  const normalizedTarget = normalizeParentId(targetParentId);
  if (normalizeParentId(source.parentId) === normalizedTarget) {
    return { allowed: true };
  }

  if (normalizedTarget === folderId) {
    return { allowed: false, reason: 'Cannot move a folder into itself.' };
  }

  const descendants = getDescendantFolderIds(folders, folderId);
  if (normalizedTarget && descendants.has(normalizedTarget)) {
    return { allowed: false, reason: 'Cannot move a folder into one of its subfolders.' };
  }

  let targetDepth = 0;
  if (normalizedTarget) {
    const targetFolder = folders.find((f) => f.id === normalizedTarget);
    if (!targetFolder) {
      return { allowed: false, reason: 'Destination folder not found.' };
    }
    if (targetFolder.listType !== source.listType) {
      return { allowed: false, reason: 'Cannot move a folder between Scans and Refund/Cancel.' };
    }
    targetDepth = getFolderDepth(folders, normalizedTarget);
  }

  const childrenByParent = new Map<string, FolderRecord[]>();
  for (const f of folders) {
    if (f.listType !== source.listType) continue;
    const p = normalizeParentId(f.parentId);
    if (!p) continue;
    const list = childrenByParent.get(p);
    if (list) list.push(f);
    else childrenByParent.set(p, [f]);
  }
  const subtreeHeight = getSubtreeHeight(folderId, childrenByParent, new Set());
  if (targetDepth + 1 + subtreeHeight > MAX_FOLDER_DEPTH) {
    return {
      allowed: false,
      reason: `Folder nesting cannot exceed ${MAX_FOLDER_DEPTH} levels.`,
    };
  }

  return { allowed: true };
}

export function flattenFoldersForTree(
  folders: FolderRecord[],
  listType: ParcelListType,
  excludeIds?: Set<string>
): FlattenedFolderNode[] {
  const scoped = folders.filter(
    (f) => f.listType === listType && (!excludeIds || !excludeIds.has(f.id))
  );
  const childrenByParent = new Map<string | null, FolderRecord[]>();
  const validIds = new Set(scoped.map((f) => f.id));

  for (const f of scoped) {
    const rawParent = normalizeParentId(f.parentId);
    const key = rawParent && validIds.has(rawParent) ? rawParent : null;
    const list = childrenByParent.get(key);
    if (list) list.push(f);
    else childrenByParent.set(key, [f]);
  }

  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  const result: FlattenedFolderNode[] = [];
  const visited = new Set<string>();

  const walk = (parentId: string | null, depth: number, parentPath: string) => {
    const children = childrenByParent.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      const path = parentPath ? `${parentPath} / ${child.name}` : child.name;
      result.push({ folder: child, depth, path });
      walk(child.id, depth + 1, path);
    }
  };

  walk(null, 0, '');
  return result;
}

export function computeFolderTreeStats(
  folders: FolderRecord[],
  directParcelCounts: Record<string, number>
): FolderTreeStats {
  const directCounts: Record<string, number> = {};
  const totalCounts: Record<string, number> = {};
  const subfolderCounts: Record<string, number> = {};
  const childrenByParent = new Map<string, string[]>();

  for (const f of folders) {
    directCounts[f.id] = directParcelCounts[f.id] ?? 0;
    subfolderCounts[f.id] = 0;
    const p = normalizeParentId(f.parentId);
    if (p) {
      const list = childrenByParent.get(p);
      if (list) list.push(f.id);
      else childrenByParent.set(p, [f.id]);
    }
  }

  for (const f of folders) {
    subfolderCounts[f.id] = (childrenByParent.get(f.id) ?? []).length;
  }

  const computeTotal = (id: string, stack: Set<string>): number => {
    if (id in totalCounts) return totalCounts[id];
    if (stack.has(id)) return 0;
    stack.add(id);
    let sum = directCounts[id] ?? 0;
    for (const childId of childrenByParent.get(id) ?? []) {
      sum += computeTotal(childId, stack);
    }
    stack.delete(id);
    totalCounts[id] = sum;
    return sum;
  };

  for (const f of folders) {
    computeTotal(f.id, new Set());
  }

  return { directCounts, totalCounts, subfolderCounts };
}
