import { Frame } from "./parts";

const COLUMNS = 25;
const ROWS = 13;
const PITCH = 24;
const SQUARE = 20;
const MARK_COLUMN = 9;
const MARK_ROW = 4;

const SIDES = new Set([
  "0-0",
  "1-1",
  "0-2",
  "1-2",
  "1-3",
  "0-4",
  "6-0",
  "5-1",
  "5-2",
  "6-2",
  "5-3",
  "6-4",
]);

const CELLS = Array.from({ length: COLUMNS * ROWS }, (_, index) => {
  const column = index % COLUMNS;
  const row = Math.floor(index / COLUMNS);
  const markColumn = column - MARK_COLUMN;
  const markRow = row - MARK_ROW;
  const inRows = markRow >= 0 && markRow <= 4;
  return {
    caret: inRows && markColumn === 3,
    key: `${column}-${row}`,
    mark: SIDES.has(`${markColumn}-${markRow}`),
    x: column * PITCH - 6,
    y: row * PITCH - 8,
  };
});

const CARET = CELLS.filter((cell) => cell.caret);

export default function Pixels() {
  return (
    <Frame nested>
      <svg className="size-full" viewBox="0 0 584 292">
        {CELLS.map((cell) => (
          <rect
            className={cell.mark ? "fill-ink-primary" : "fill-line-faint/30"}
            height={SQUARE}
            key={cell.key}
            width={SQUARE}
            x={cell.x}
            y={cell.y}
          />
        ))}
        {CARET.map((cell) => (
          <rect
            className="graphic-caret fill-ink-primary"
            height={SQUARE}
            key={cell.key}
            width={SQUARE}
            x={cell.x}
            y={cell.y}
          />
        ))}
      </svg>
    </Frame>
  );
}
