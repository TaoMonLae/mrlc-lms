import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { GameArt } from './GameArt';
import { gameCatalog, type GameId } from './gameCatalog';
import './game-hub.css';

type GameIntroProps = {
  game: GameId;
  title?: string;
  description?: string;
  action?: ReactNode;
};

export function GameIntro({ game, title, description, action }: GameIntroProps) {
  const entry = gameCatalog[game];
  return (
    <>
      <Link className="gh-back" to="/games"><ArrowLeft size={18} /> All games</Link>
      <header className="gl-header">
        <div className="gl-title">
          <h1>{title ?? entry.title}</h1>
          <p>{description ?? entry.description}</p>
          {action && <div className="gl-actions">{action}</div>}
        </div>
        <GameArt game={game} />
      </header>
    </>
  );
}

export function GameLaunch({ children, ...intro }: GameIntroProps & { children: ReactNode }) {
  return (
    <div className="gh-page gl-page">
      <GameIntro {...intro} />
      {children}
    </div>
  );
}
