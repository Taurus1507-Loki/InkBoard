import type { CanvasElement } from '@/core/model';

export interface SceneCommand {
  id: string;
  label: string;
  pageId: string;
  apply(elements: CanvasElement[]): CanvasElement[];
  invert(elements: CanvasElement[]): CanvasElement[];
}

export function createAddElementsCommand(
  id: string,
  pageId: string,
  added: CanvasElement[],
  label = 'Add elements',
): SceneCommand {
  const addedIds = new Set(added.map((e) => e.id));
  return {
    id,
    label,
    pageId,
    apply(elements) {
      return [...elements.filter((e) => !addedIds.has(e.id)), ...added];
    },
    invert(elements) {
      return elements.filter((e) => !addedIds.has(e.id));
    },
  };
}

export function createRemoveElementsCommand(
  id: string,
  pageId: string,
  removed: CanvasElement[],
  label = 'Remove elements',
): SceneCommand {
  const removedIds = new Set(removed.map((e) => e.id));
  return {
    id,
    label,
    pageId,
    apply(elements) {
      return elements.filter((e) => !removedIds.has(e.id));
    },
    invert(elements) {
      return [...elements.filter((e) => !removedIds.has(e.id)), ...removed];
    },
  };
}

export function createReplaceElementsCommand(
  id: string,
  pageId: string,
  before: CanvasElement[],
  after: CanvasElement[],
  label = 'Update elements',
): SceneCommand {
  const beforeIds = new Set(before.map((e) => e.id));
  const afterIds = new Set(after.map((e) => e.id));
  return {
    id,
    label,
    pageId,
    apply(elements) {
      return [...elements.filter((e) => !beforeIds.has(e.id) && !afterIds.has(e.id)), ...after];
    },
    invert(elements) {
      return [...elements.filter((e) => !afterIds.has(e.id) && !beforeIds.has(e.id)), ...before];
    },
  };
}

export class CommandHistory {
  private undoStack: SceneCommand[] = [];
  private redoStack: SceneCommand[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 100) {
    this.maxSize = maxSize;
  }

  execute(elements: CanvasElement[], command: SceneCommand): CanvasElement[] {
    const next = command.apply(elements);
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxSize) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    return next;
  }

  undo(elements: CanvasElement[]): { elements: CanvasElement[]; command: SceneCommand | null } {
    const command = this.undoStack.pop();
    if (!command) return { elements, command: null };
    const next = command.invert(elements);
    this.redoStack.push(command);
    return { elements: next, command };
  }

  redo(elements: CanvasElement[]): { elements: CanvasElement[]; command: SceneCommand | null } {
    const command = this.redoStack.pop();
    if (!command) return { elements, command: null };
    const next = command.apply(elements);
    this.undoStack.push(command);
    return { elements: next, command };
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  getDepth(): { undo: number; redo: number } {
    return { undo: this.undoStack.length, redo: this.redoStack.length };
  }
}
