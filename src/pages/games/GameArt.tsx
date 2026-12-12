import { BookOpen, CalendarDays, Check, FileSearch, Sparkle } from 'lucide-react';
import { ChessPieceIcon } from './chess/pieceIcons';
import type { GameId } from './gameCatalog';

export function WordTiles() {
  return <div className="ga-letters">{['W', 'O', 'R', 'D'].map(letter => <span key={letter}>{letter}</span>)}</div>;
}

function Board({ chess }: { chess: boolean }) {
  return (
    <div className="ga-board">
      {Array.from({ length: 16 }, (_, index) => (
        <span key={index}>
          {chess && index === 5 && <ChessPieceIcon type="n" color="w" className="size-[85%]" />}
          {chess && index === 10 && <ChessPieceIcon type="k" color="b" className="size-[90%]" />}
          {!chess && [1, 6, 9, 14].includes(index) && <i />}
        </span>
      ))}
    </div>
  );
}

const previews = {
  wordConnect: () => <WordTiles />,
  quest: () => <div className="ga-quest"><span><BookOpen size={30} /></span><span lang="mnw">မန်</span><Sparkle size={24} fill="currentColor" /></div>,
  trail: () => <WordTiles />,
  evidence: () => <div className="ga-evidence"><FileSearch size={37} strokeWidth={1.8} /><span /><span /><i><Check size={23} strokeWidth={3} /></i></div>,
  daily: () => <div className="ga-daily"><CalendarDays size={67} strokeWidth={1.5} /><Sparkle size={27} fill="currentColor" /></div>,
  sudoku: () => <div className="ga-sudoku">{['1', '', '3', '', '2', '', '2', '', '1'].map((number, index) => <span key={index}>{number}</span>)}</div>,
  chess: () => <Board chess />,
  checkers: () => <Board chess={false} />,
  periodic: () => <div className="ga-elements">{[[1, 'H'], [6, 'C'], [8, 'O']].map(([number, symbol]) => <span key={number}><small>{number}</small>{symbol}</span>)}</div>,
  snake: () => (
    <svg className="ga-arcade" viewBox="0 0 168 112">
      <path d="M28 88h42V27h51v51" fill="none" stroke="currentColor" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="117" cy="78" r="2.7" fill="#11342c" />
      <circle cx="125" cy="78" r="2.7" fill="#11342c" />
      <circle cx="148" cy="91" r="6" fill="#ffc26f" />
    </svg>
  ),
  pacman: () => (
    <svg className="ga-arcade" viewBox="0 0 168 112">
      <path d="M12 85V24h54v17H35v26h85v20h34V25h-50v18h28" fill="none" stroke="#8ba4ff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M88 55 71 47a18 18 0 1 0 0 16z" fill="#ffd36c" />
      <circle cx="101" cy="55" r="3" fill="#ffe9a9" />
      <circle cx="117" cy="55" r="3" fill="#ffe9a9" />
      <circle cx="133" cy="55" r="3" fill="#ffe9a9" />
    </svg>
  ),
};

export function GameArt({ game }: { game: GameId }) {
  const Preview = previews[game];
  return <div className={`ga-cover ga-${game}`} aria-hidden="true"><div className="ga-object"><Preview /></div></div>;
}
