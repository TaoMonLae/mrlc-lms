import { Link } from 'react-router';
import { Play } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { GameLaunch } from '../GameLaunch';
import { getLevelLayout, TOTAL_LEVELS } from './utils/levels';

const chapters = [
  { label: 'The originals', detail: 'Learn the three maze families.' },
  { label: 'Northern passages', detail: 'Find new shortcuts across the upper lanes.' },
  { label: 'Eastern express', detail: 'Explore openings on the right side.' },
  { label: 'Southern passages', detail: 'Work through the lower corridors.' },
  { label: 'Western express', detail: 'Finish with routes through the left side.' },
];

export default function PacmanSelectPage() {
  return (
    <GameLaunch game="pacman" action={
      <Link to="/games/pacman/play" className={buttonVariants({ className: "gl-submit" })}><Play size={18} /> Play Pac-Man</Link>
    }>
      <div className="gl-columns">
        <section className="gl-panel gl-section" aria-labelledby="pacman-how">
          <h2 id="pacman-how">How to play</h2>
          <div className="space-y-3 text-muted-foreground">
            <p>Eat every pellet to unlock the next stage. Choose Classic, Time Attack, Survival, or Practice in the game settings.</p>
            <p>Move with the arrow keys or WASD. Press Space for a power boost and P or Esc to pause.</p>
            <p>On phones and tablets, use the on-screen controls.</p>
          </div>
        </section>
        <section className="gl-panel gl-section" aria-labelledby="pacman-stages">
          <h2 id="pacman-stages">{TOTAL_LEVELS}-stage maze campaign</h2>
          <ol className="divide-y divide-border">
            {chapters.map((chapter, index) => {
              const first = index * 3 + 1;
              const last = Math.min(TOTAL_LEVELS, first + 2);
              return (
                <li key={chapter.label} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <h3 className="font-bold">{chapter.label}</h3>
                    <span className="text-sm text-muted-foreground">Stages {first}–{last}</span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{chapter.detail}</p>
                  <p className="mt-1 text-sm">{[first, first + 1, last].map(stage => getLevelLayout(stage).name).join(' · ')}</p>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </GameLaunch>
  );
}
