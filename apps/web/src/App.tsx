import React from "react";
import KanbanBoard from "./components/KanbanBoard";
import type { KanbanColumn } from "./components/KanbanBoard";
import { useKanbanState } from "./hooks/useKanbanState";

const INITIAL_COLUMNS: KanbanColumn[] = [
  {
    id: "applied",
    name: "Applied",
    cards: [
      { id: "c1", name: "Alice Johnson" },
      { id: "c2", name: "Bob Smith" },
    ],
  },
  {
    id: "screening",
    name: "Screening",
    cards: [{ id: "c3", name: "Carol White" }],
  },
  {
    id: "interview",
    name: "Interview",
    cards: [{ id: "c4", name: "David Lee" }],
  },
  {
    id: "offer",
    name: "Offer",
    cards: [],
  },
];

/**
 * Root application component.
 * Feature-specific pages and components will be added in subsequent tasks.
 */
export default function App(): React.JSX.Element {
  const { columns, moveCard, revertMove } = useKanbanState(INITIAL_COLUMNS);

  async function handleCardDrop(cardId: string, targetColumnId: string) {
    // Find source column
    const fromColumn = columns.find((col) =>
      col.cards.some((card) => card.id === cardId),
    );
    if (!fromColumn || fromColumn.id === targetColumnId) return;

    moveCard(cardId, fromColumn.id, targetColumnId);

    try {
      // Placeholder for real API call, e.g.:
      // await api.moveCandidate(cardId, targetColumnId);
    } catch {
      revertMove(cardId, fromColumn.id, targetColumnId);
    }
  }

  return (
    <div>
      <h1>Multi-Tenant ATS</h1>
      <KanbanBoard columns={columns} onCardDrop={handleCardDrop} />
    </div>
  );
}
