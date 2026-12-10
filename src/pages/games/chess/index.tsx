import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Color, PieceSymbol } from 'chess.js';
import { Bot, Play, Trophy, Users, Wifi } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '../../../providers/AuthProvider';
import { GameLaunch } from '../GameLaunch';
import { ChessPieceIcon } from './pieceIcons';

type Opponent = 'AI' | 'HUMAN' | 'ONLINE';

const backRank: PieceSymbol[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

const difficulties = [
  { id: 'EASY', label: 'Easy', description: 'Relaxed play with unpredictable moves' },
  { id: 'MEDIUM', label: 'Medium', description: 'Checks your best reply before moving' },
  { id: 'HARD', label: 'Hard', description: 'Plans a couple of moves ahead' },
] as const;

const opponentNotes: Record<Opponent, string> = {
  AI: 'You play White against the computer.',
  HUMAN: 'Pass the device between two players.',
  ONLINE: 'Colours are assigned randomly when a challenge is accepted.',
};

export default function ChessSelectPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [opponent, setOpponent] = useState<Opponent>('AI');
  const [difficulty, setDifficulty] = useState<(typeof difficulties)[number]['id']>('MEDIUM');
  const peer = user?.role === 'STUDENT' ? 'classmate' : 'colleague';
  const opponents = [
    { id: 'AI', label: 'Computer', icon: Bot },
    { id: 'HUMAN', label: 'Local friend', icon: Users },
    { id: 'ONLINE', label: `Challenge a ${peer}`, icon: Wifi },
  ] as const;

  function startGame() {
    if (opponent === 'ONLINE') {
      navigate('/games/chess/lobby');
      return;
    }
    const params = new URLSearchParams({ opponent });
    if (opponent === 'AI') params.set('difficulty', difficulty);
    navigate(`/games/chess/play?${params.toString()}`);
  }

  return (
    <GameLaunch game="chess" action={
      <Link to="/games/chess/leaderboard" className={buttonVariants({ variant: "outline", className: "gl-submit" })}>
        <Trophy size={18} /> Leaderboard
      </Link>
    }>
      <div className="gl-columns">
        <section className="gl-panel gl-section" aria-labelledby="chess-opponent">
          <h2 id="chess-opponent">Choose an opponent</h2>
          <div className="gl-options gl-chess-opponents" role="group" aria-labelledby="chess-opponent">
            {opponents.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" className="gl-option" aria-pressed={opponent === id} onClick={() => setOpponent(id)}>
                <Icon size={20} /> <strong>{label}</strong>
              </button>
            ))}
          </div>
          {opponent === 'AI' && (
            <div className="mt-5">
              <h3 id="chess-difficulty" className="mb-2 font-bold">Computer strength</h3>
              <div className="gl-options gl-difficulties" role="group" aria-labelledby="chess-difficulty">
                {difficulties.map(option => (
                  <button key={option.id} type="button" className="gl-option" aria-pressed={difficulty === option.id} onClick={() => setDifficulty(option.id)}>
                    <strong>{option.label}</strong>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{difficulties.find(option => option.id === difficulty)?.description}</p>
            </div>
          )}
          {opponent === 'ONLINE' && <p className="mt-4 text-muted-foreground">Send challenges, see who’s online, and resume games from the multiplayer lobby.</p>}
          <Button onClick={startGame} className="gl-submit mt-5">
            <Play size={17} /> {opponent === 'ONLINE' ? 'Open multiplayer lobby' : 'Start game'}
          </Button>
        </section>

        <figure className="gl-panel">
          <div className="gl-chess-board" aria-hidden="true">
            {Array.from({ length: 64 }, (_, index) => {
              const row = Math.floor(index / 8);
              const col = index % 8;
              const type: PieceSymbol | null = row === 0 || row === 7 ? backRank[col] : row === 1 || row === 6 ? 'p' : null;
              const color: Color | null = row <= 1 ? 'b' : row >= 6 ? 'w' : null;
              return (
                <div key={index} className={(row + col) % 2 ? 'gl-chess-dark' : ''}>
                  {type && color && <ChessPieceIcon type={type} color={color} className="size-[78%]" />}
                </div>
              );
            })}
          </div>
          <figcaption className="mt-3">
            <strong>Classical starting position</strong>
            <p className="mt-1 text-sm text-muted-foreground">{opponentNotes[opponent]}</p>
          </figcaption>
        </figure>
      </div>
    </GameLaunch>
  );
}
