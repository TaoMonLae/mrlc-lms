import React from "react";
import { SimpleSudoku } from "@/src/lib/sudoku/engine/types";

const GridLineX = ({ top, width, makeBold }: { top: number; width: number; makeBold: boolean }) => (
  <span
    className={`absolute left-0 h-px transform -translate-y-1/2 ${makeBold ? "bg-gray-400 dark:bg-gray-400" : "bg-gray-200 dark:bg-gray-600"}`}
    style={{
      width: `${width}%`,
      top: `${top}%`,
    }}
  />
);

const GridLineY = ({ left, height, makeBold }: { left: number; height: number; makeBold: boolean }) => (
  <span
    className={`absolute top-0 w-px transform -translate-x-1/2 ${makeBold ? "bg-gray-400 dark:bg-gray-400" : "bg-gray-200 dark:bg-gray-600"}`}
    style={{
      height: `${height}%`,
      left: `${left}%`,
    }}
  />
);

const SudokuPreviewGrid = React.memo(
  ({ width, height, hideLeftRight = false }: { width: number; height: number; hideLeftRight?: boolean }) => {
    return (
      <span>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
          const hide = [0, 9].includes(i);
          if (hideLeftRight && hide) {
            return null;
          }
          const makeBold = [3, 6].includes(i);
          return <GridLineX makeBold={makeBold} key={i} width={width} top={(i * height) / 9} />;
        })}
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
          const hide = [0, 9].includes(i);
          if (hideLeftRight && hide) {
            return null;
          }
          const makeBold = [3, 6].includes(i);
          return <GridLineY makeBold={makeBold} key={i} height={height} left={(i * height) / 9} />;
        })}
      </span>
    );
  },
);

export default class SudokuPreview extends React.PureComponent<{
  sudoku: SimpleSudoku;
  id: number;
  darken?: boolean;
  size?: number;
  onClick: () => void;
}> {
  render() {
    const { sudoku, id, onClick, size = 150 } = this.props;
    const containerHeight = size;
    const containerWidth = size;
    const height = 100;
    const width = 100;
    const fontSize = size / 16;

    const xSection = height / 9;
    const ySection = width / 9;

    return (
      <button
        type="button"
        aria-label={`Select sudoku ${id}`}
        className="group block rounded-sm select-none"
        data-testid={`sudoku-preview-${id}`}
        onClick={onClick}
      >
        <span
          className="relative block rounded-sm bg-gray-100 dark:bg-gray-700"
          aria-hidden="true"
          style={{
            height: containerHeight,
            width: containerWidth,
            fontSize,
            lineHeight: 1,
          }}
        >
          <SudokuPreviewGrid width={width} height={height} hideLeftRight />
          <span
            className="pointer-events-none absolute z-10 top-0.5 left-1 font-bold text-black dark:text-white opacity-30 select-none"
            style={{ fontSize: size / 8 }}
          >
            {id}
          </span>
          {sudoku.map((row, y) => {
            return (
              <span key={y}>
                {row.map((n, x) => {
                  return n !== 0 ? (
                    <span
                      key={x}
                      className="text-black dark:text-white"
                      style={{
                        position: "absolute",
                        left: xSection * (x + 0.5) + "%",
                        top: ySection * (y + 0.5) + "%",
                        transform: "translate(-50%, -50%)",
                      }}
                    >
                      {n}
                    </span>
                  ) : null;
                })}
              </span>
            );
          })}
          {this.props.darken ? (
            <span className="absolute z-20 top-0 left-0 w-full h-full bg-black opacity-20 group-hover:opacity-0 group-focus-visible:opacity-0 motion-safe:transition-opacity" />
          ) : null}
        </span>
      </button>
    );
  }
}
