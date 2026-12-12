import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { BookOpen, Bot, CircleDot, Gamepad2, Play, Trophy, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '../../../providers/AuthProvider';
import { GameLaunch } from '../GameLaunch';
import CheckerVocabularyManager from './CheckerVocabularyManager';
import CheckersLeaderboard from './Leaderboard';

const modes = [
  { id: 'classic', name: 'Classic', description: 'Jump, capture, and crown your pieces.', icon: CircleDot },
  { id: 'vocabulary', name: 'Vocabulary', description: 'Answer a definition quiz to complete each move.', icon: BookOpen },
] as const;

const difficulties = [
  { id: 'EASY', label: 'Easy', description: 'Great for beginners' },
  { id: 'MEDIUM', label: 'Medium', description: 'A fair challenge' },
  { id: 'HARD', label: 'Hard', description: 'Think carefully!' },
] as const;

export default function CheckersSelectPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'vocabulary' ? 'vocabulary' : 'classic';
  const showLeaderboard = searchParams.get('tab') === 'leaderboard';
  const { user } = useAuth();
  const canManageVocab = user?.role === 'ADMIN' || user?.role === 'TEACHER';
  const [showVocabManager, setShowVocabManager] = useState(false);
  const [opponent, setOpponent] = useState<'AI' | 'HUMAN'>('AI');
  const [difficulty, setDifficulty] = useState<(typeof difficulties)[number]['id']>('MEDIUM');

  function setLeaderboard(visible: boolean) {
    const next = new URLSearchParams(searchParams);
    if (visible) next.set('tab', 'leaderboard');
    else next.delete('tab');
    setSearchParams(next, { replace: true, preventScrollReset: true });
  }

  function startGame() {
    const params = new URLSearchParams({ mode, opponent });
    if (opponent === 'AI') params.set('difficulty', difficulty);
    navigate(`/games/checkers/play?${params.toString()}`);
  }

  return (
    <GameLaunch game="checkers">
      <div className="gh-filters mb-4" role="group" aria-label="Checkers sections">
        <button type="button" aria-pressed={!showLeaderboard} onClick={() => setLeaderboard(false)}><Gamepad2 size={17} /> Play</button>
        <button type="button" aria-pressed={showLeaderboard} onClick={() => setLeaderboard(true)}><Trophy size={17} /> Leaderboard</button>
      </div>
      {showLeaderboard ? <div className="gl-legacy-panel"><CheckersLeaderboard /></div> : (
        <div className="gl-columns">
          <section className="gl-panel gl-section" aria-labelledby="checkers-mode">
            <h2 id="checkers-mode">Choose a mode</h2>
            <div className="gl-options" role="group" aria-labelledby="checkers-mode">
              {modes.map(({ id, name, description, icon: Icon }) => (
                <button key={id} type="button" className="gl-option" aria-pressed={mode === id} onClick={() => setSearchParams({ mode: id }, { preventScrollReset: true })}>
                  <Icon size={21} />
                  <span><strong>{name}</strong><small>{description}</small></span>
                </button>
              ))}
            </div>
            <h3 id="checkers-opponent" className="mb-2 mt-5 font-bold">Opponent</h3>
            <div className="gl-options gl-compact-options" role="group" aria-labelledby="checkers-opponent">
              <button type="button" className="gl-option" aria-pressed={opponent === 'AI'} onClick={() => setOpponent('AI')}><Bot size={20} /> Computer</button>
              <button type="button" className="gl-option" aria-pressed={opponent === 'HUMAN'} onClick={() => setOpponent('HUMAN')}><Users size={20} /> Local friend</button>
            </div>
            {opponent === 'AI' && (
              <div className="mt-5">
                <h3 id="checkers-difficulty" className="mb-2 font-bold">Computer strength</h3>
                <div className="gl-options gl-difficulties" role="group" aria-labelledby="checkers-difficulty">
                  {difficulties.map(option => (
                    <button key={option.id} type="button" className="gl-option" aria-pressed={difficulty === option.id} onClick={() => setDifficulty(option.id)}>
                      <strong>{option.label}</strong>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{difficulties.find(option => option.id === difficulty)?.description}</p>
              </div>
            )}
            <Button onClick={startGame} className="gl-submit mt-5"><Play size={17} /> Start game</Button>
          </section>

          <section className="gl-panel gl-section" aria-labelledby="checkers-rules">
            <h2 id="checkers-rules">How to play</h2>
            <p className="text-muted-foreground">Captures are required. Keep jumping when you can, and reach the far side to crown a king.</p>
            <p className="mt-3 text-muted-foreground">Undo moves, mute sound, or check class and school rankings on the leaderboard.</p>
          </section>
        </div>
      )}
      {canManageVocab && !showLeaderboard && (
        <div className="mt-5">
          <Button variant="outline" className="gl-submit" aria-expanded={showVocabManager} onClick={() => setShowVocabManager(value => !value)}>
            <BookOpen size={18} /> {showVocabManager ? 'Hide vocabulary manager' : 'Manage vocabulary'}
          </Button>
          {showVocabManager && <div className="gl-legacy-panel mt-3"><CheckerVocabularyManager /></div>}
        </div>
      )}
    </GameLaunch>
  );
}
