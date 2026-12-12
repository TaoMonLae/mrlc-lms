import { ArrowRight, BookOpen, Brain, Gamepad2, LayoutGrid, Play, ShieldCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../../providers/AuthProvider';
import { GameArt } from './GameArt';
import { gameCatalog, type GameId } from './gameCatalog';
import { LEVELS } from './word-connect/content';
import { isComplete } from './word-connect/engine';
import { useAdventure } from './word-connect/useAdventure';
import './game-hub.css';

const shelves = [
  { id: 'words', title: 'Words & discovery', label: 'Words', icon: BookOpen, games: ['quest', 'trail', 'evidence', 'daily'] },
  { id: 'thinking', title: 'Puzzles & strategy', label: 'Puzzles', icon: Brain, games: ['sudoku', 'chess', 'checkers', 'periodic'] },
  { id: 'arcade', title: 'Arcade', label: 'Arcade', icon: Gamepad2, games: ['snake', 'pacman'] },
] as const satisfies ReadonlyArray<{ id: string; title: string; label: string; icon: typeof BookOpen; games: readonly GameId[] }>;

function FeaturedGame() {
  const { progress } = useAdventure();
  const completed = LEVELS.filter(level => isComplete(level, progress.levels[level.id])).length;
  const next = LEVELS.find(level => !isComplete(level, progress.levels[level.id]));

  return (
    <section className="gh-feature" aria-labelledby="gh-feature-title">
      <div className="gh-feature-copy">
        <p className="gh-feature-label">Featured game <span aria-hidden="true">·</span> A1–C1</p>
        <h2 id="gh-feature-title">Word Connect</h2>
        <p className="gh-feature-description">{gameCatalog.wordConnect.description}</p>
        <div className="gh-feature-actions">
          {next && (
            <Link to={`/games/word-connect/play/${next.id}`} className="gh-play">
              <Play size={17} fill="currentColor" />
              {completed ? 'Continue Word Connect' : 'Start Word Connect'}
            </Link>
          )}
          <Link to={gameCatalog.wordConnect.to} className="gh-map">Level map <ArrowRight size={16} /></Link>
        </div>
        <div className="gh-progress">
          <progress value={completed} max={LEVELS.length} aria-label="Word Connect levels complete" />
          <span>{completed} / {LEVELS.length} levels complete</span>
        </div>
      </div>
      <div className="gh-feature-art" aria-hidden="true">
        <div className="gh-tile-grid">
          <span>W</span><span>O</span><span>R</span><span>D</span>
          <span>I</span><span>N</span><span>D</span>
        </div>
        <img src="/games/word-connect/pip-cover.webp" width="600" height="657" alt="" />
      </div>
    </section>
  );
}

export default function GameHub() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const isStudentOrTeacher = user?.role === 'STUDENT' || user?.role === 'TEACHER';
  const canManage = user?.role === 'ADMIN' || user?.role === 'TEACHER';
  const category = shelves.find(shelf => shelf.id === params.get('category'));
  const visibleShelves = category ? [category] : shelves;

  function selectCategory(id: string) {
    setParams(current => {
      const next = new URLSearchParams(current);
      if (id) next.set('category', id);
      else next.delete('category');
      return next;
    }, { preventScrollReset: true });
  }

  return (
    <div className="gh-page">
      <header className="gh-heading">
        <div>
          <h1>Games for curious minds.</h1>
          <p>Play with words, solve a puzzle, or jump into the arcade.</p>
        </div>
        {canManage && <Link className="gh-back" to="/games/controls"><ShieldCheck size={18} /> Game time controls</Link>}
      </header>

      <FeaturedGame />

      <div className="gh-library">
        <div className="gh-library-heading">
          <h2>Game library</h2>
          <div className="gh-filters" role="group" aria-label="Filter game library">
            {[{ id: '', label: 'All games', icon: LayoutGrid }, ...shelves].map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={(category?.id ?? '') === id} onClick={() => selectCategory(id)}>
                <Icon size={17} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        </div>
        {visibleShelves.map(shelf => (
          <section key={shelf.id} className="gh-shelf" aria-labelledby={`gh-shelf-${shelf.id}`}>
            <h3 id={`gh-shelf-${shelf.id}`}>{shelf.title}</h3>
            <ul className="gh-grid">
              {shelf.games.filter(id => isStudentOrTeacher || !('studentOrTeacher' in gameCatalog[id])).map(id => {
                const game = gameCatalog[id];
                return (
                  <li key={id}>
                    <Link className="gh-card" to={game.to} aria-labelledby={`gh-card-${id}`} aria-describedby={`gh-description-${id}`}>
                      <GameArt game={id} />
                      <div className="gh-card-copy">
                        <h4 id={`gh-card-${id}`}>{game.title}</h4>
                        <ArrowRight size={18} aria-hidden="true" />
                        <p id={`gh-description-${id}`}>{game.description}</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
