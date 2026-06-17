import { useState } from "react";
import type { KanbanColumn } from "../components/KanbanBoard";

export interface UseKanbanStateResult {
  columns: KanbanColumn[];
  moveCard: (cardId: string, fromColumnId: string, toColumnId: string) => void;
  revertMove: (cardId: string, fromColumnId: string, toColumnId: string) => void;
  setColumns: React.Dispatch<React.SetStateAction<KanbanColumn[]>>;
}

/**
 * Manages Kanban board state with optimistic updates.
 *
 * Usage:
 *   const { columns, moveCard, revertMove, setColumns } = useKanbanState(initial);
 *
 * On drag-drop:
 *   1. Call moveCard() — immediately updates local state (optimistic)
 *   2. Await the API call
 *   3. If API fails, call revertMove() to undo the optimistic update
 */
export function useKanbanState(
  initialColumns: KanbanColumn[],
): UseKanbanStateResult {
  const [columns, setColumns] = useState<KanbanColumn[]>(initialColumns);

  /**
   * Moves a card from one column to another in local state (optimistic).
   */
  function moveCard(
    cardId: string,
    fromColumnId: string,
    toColumnId: string,
  ): void {
    setColumns((prev) => {
      const fromCol = prev.find((c) => c.id === fromColumnId);
      const card = fromCol?.cards.find((c) => c.id === cardId);
      if (!card) return prev; // card not found — no-op

      return prev.map((col) => {
        if (col.id === fromColumnId) {
          return { ...col, cards: col.cards.filter((c) => c.id !== cardId) };
        }
        if (col.id === toColumnId) {
          return { ...col, cards: [...col.cards, card] };
        }
        return col;
      });
    });
  }

  /**
   * Reverts a previous optimistic move (card went from→to, put it back).
   */
  function revertMove(
    cardId: string,
    fromColumnId: string,
    toColumnId: string,
  ): void {
    // The card is currently in toColumnId; move it back to fromColumnId
    setColumns((prev) => {
      const toCol = prev.find((c) => c.id === toColumnId);
      const card = toCol?.cards.find((c) => c.id === cardId);
      if (!card) return prev;

      return prev.map((col) => {
        if (col.id === toColumnId) {
          return { ...col, cards: col.cards.filter((c) => c.id !== cardId) };
        }
        if (col.id === fromColumnId) {
          return { ...col, cards: [...col.cards, card] };
        }
        return col;
      });
    });
  }

  return { columns, moveCard, revertMove, setColumns };
}
