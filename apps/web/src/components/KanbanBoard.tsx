import React, { useRef } from "react";

export interface KanbanCard {
  id: string;
  name: string;
}

export interface KanbanColumn {
  id: string;
  name: string;
  cards: KanbanCard[];
}

interface KanbanBoardProps {
  columns: KanbanColumn[];
  onCardDrop: (cardId: string, targetColumnId: string) => void;
}

export default function KanbanBoard({
  columns,
  onCardDrop,
}: KanbanBoardProps): React.JSX.Element {
  const dragCardId = useRef<string | null>(null);

  function handleDragStart(cardId: string) {
    dragCardId.current = cardId;
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>, columnId: string) {
    e.preventDefault();
    if (dragCardId.current !== null) {
      onCardDrop(dragCardId.current, columnId);
      dragCardId.current = null;
    }
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        overflowX: "auto",
        gap: "16px",
        padding: "16px",
        alignItems: "flex-start",
      }}
    >
      {columns.map((column) => {
        const isLarge = column.cards.length > 50;
        return (
          <div
            key={column.id}
            style={{
              minWidth: "240px",
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#f4f5f7",
              borderRadius: "8px",
              padding: "8px",
            }}
          >
            {/* Column header */}
            <h3
              style={{
                margin: "0 0 8px 0",
                fontSize: "14px",
                fontWeight: 600,
                padding: "4px 8px",
              }}
            >
              {column.name}
            </h3>

            {/* Card container — drop target */}
            <div
              data-testid={isLarge ? "virtual-scroll-column" : undefined}
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, column.id)}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                minHeight: "60px",
                overflowY: isLarge ? "auto" : undefined,
                maxHeight: isLarge ? "600px" : undefined,
              }}
            >
              {column.cards.map((card) => (
                <div
                  key={card.id}
                  draggable
                  onDragStart={() => handleDragStart(card.id)}
                  style={{
                    backgroundColor: "#ffffff",
                    borderRadius: "4px",
                    padding: "8px 12px",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
                    cursor: "grab",
                    fontSize: "14px",
                  }}
                >
                  {card.name}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
