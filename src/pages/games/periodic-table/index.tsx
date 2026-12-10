import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Blocks, Grid3x3, Timer, Zap } from 'lucide-react';
import { GameLaunch } from '../GameLaunch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { PeriodicTableGrid } from '@/src/components/games/periodic-table/PeriodicTableGrid';
import {
  CATEGORY_LABELS,
  CATEGORY_STYLES,
  electronShells,
  typicalNeutronCount,
  type ElementCategory,
  type PeriodicElement,
} from '@/shared/periodicTable';

const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS) as ElementCategory[];

const GAME_CARDS = [
  {
    to: '/games/periodic-table/quiz',
    icon: Grid3x3,
    title: 'Element Quiz',
    description: 'Multiple-choice questions on symbols, names, atomic numbers, and categories.',
  },
  {
    to: '/games/periodic-table/match',
    icon: Blocks,
    title: 'Element Match',
    description: 'Flip cards to match each element’s symbol with its name.',
  },
  {
    to: '/games/periodic-table/speed-tap',
    icon: Timer,
    title: 'Speed Tap',
    description: 'Tap every element in a category before the clock runs out.',
  },
  {
    to: '/games/periodic-table/build-atom',
    icon: Zap,
    title: 'Build an Atom',
    description: 'Add protons, neutrons, and electrons to match a target element.',
  },
] as const;

function ElementDetailDialog({ element, onOpenChange }: { element: PeriodicElement | null; onOpenChange: (open: boolean) => void }) {
  if (!element) return null;
  const style = CATEGORY_STYLES[element.category];
  const electrons = element.number;
  const neutrons = typicalNeutronCount(element);
  const shells = electronShells(electrons);
  return (
    <Dialog open={Boolean(element)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <span className={`grid size-12 place-items-center rounded-xl border text-xl font-black ${style.bg} ${style.text} ${style.border}`}>
              {element.symbol}
            </span>
            {element.name}
          </DialogTitle>
          <DialogDescription>Atomic number {element.number} &middot; {CATEGORY_LABELS[element.category]}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border border-slate-200 p-3 dark:border-surface-raised">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Atomic mass</p>
            <p className="mt-1 font-black text-slate-900 dark:text-white">{element.mass}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3 dark:border-surface-raised">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Phase at room temp</p>
            <p className="mt-1 font-black capitalize text-slate-900 dark:text-white">{element.phase}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3 dark:border-surface-raised">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Period</p>
            <p className="mt-1 font-black text-slate-900 dark:text-white">{element.period}</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3 dark:border-surface-raised">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Group</p>
            <p className="mt-1 font-black text-slate-900 dark:text-white">{element.group ?? '—'}</p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 p-3 text-sm dark:border-surface-raised">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Protons / neutrons / electrons</p>
          <p className="mt-1 font-black text-slate-900 dark:text-white">{element.number} / {neutrons} / {electrons}</p>
          <p className="mt-2 text-xs font-bold uppercase tracking-wide text-slate-400">Electron shells</p>
          <p className="mt-1 font-black text-slate-900 dark:text-white">{shells.join(', ')}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function PeriodicTableHubPage() {
  const [selected, setSelected] = useState<PeriodicElement | null>(null);

  return (
    <GameLaunch game="periodic">
      <section className="gl-section" aria-labelledby="periodic-games">
        <h2 id="periodic-games">Play a game</h2>
        <div className="gh-grid">
          {GAME_CARDS.map(({ to, icon: Icon, title, description }) => (
            <Link key={to} to={to} className="gh-card" aria-label={title}>
              <div className="ga-cover ga-periodic" aria-hidden="true"><Icon size={42} strokeWidth={1.8} /></div>
              <div className="gh-card-copy">
                <h3 className="font-bold">{title}</h3><ArrowRight size={18} aria-hidden="true" />
                <p>{description}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="gl-section" aria-labelledby="periodic-reference">
        <h2 id="periodic-reference">Explore the elements</h2>
        <p className="mb-3 text-muted-foreground">Select an element to see its atomic mass, properties, and electron shells.</p>
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-surface-raised dark:bg-surface-indigo sm:p-5">
          <div className="min-w-[720px]">
            <PeriodicTableGrid onTileClick={setSelected} />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORY_ORDER.map((category) => {
            const style = CATEGORY_STYLES[category];
            return (
              <Badge key={category} variant="outline" className={`${style.bg} ${style.text} ${style.border}`}>
                {CATEGORY_LABELS[category]}
              </Badge>
            );
          })}
        </div>

      </section>

      <ElementDetailDialog element={selected} onOpenChange={(open) => { if (!open) setSelected(null); }} />
    </GameLaunch>
  );
}
