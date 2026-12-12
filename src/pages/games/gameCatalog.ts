export const gameCatalog = {
  wordConnect: { title: 'Word Connect', description: 'Connect letters with Pip to solve crosswords and discover new words.', to: '/games/word-connect' },
  quest: { title: 'Learning Quest', description: 'Explore stories, lessons, and language challenges.', to: '/games/language-quest' },
  trail: { title: 'Word Trail', description: 'Follow clues and build a path of words.', to: '/games/word-trail', studentOrTeacher: true },
  evidence: { title: 'Evidence Detective', description: 'Read a source, find the evidence, and explain your reasoning.', to: '/games/evidence-detective' },
  daily: { title: 'Daily Quest', description: 'Take on a fresh challenge today.', to: '/daily-quest', studentOrTeacher: true },
  sudoku: { title: 'Sudoku', description: 'Start a new number puzzle or continue one you’ve saved.', to: '/games/sudoku' },
  chess: { title: 'Chess', description: 'Plan your moves against the computer or another player.', to: '/games/chess' },
  checkers: { title: 'Checkers', description: 'Jump, capture, and think ahead in classic or vocabulary mode.', to: '/games/checkers' },
  periodic: { title: 'Periodic Table', description: 'Get to know the elements through four science games.', to: '/games/periodic-table' },
  snake: { title: 'Snake', description: 'Grow your snake in the neon arena or collect vocabulary words.', to: '/games/snake' },
  pacman: { title: 'Pac-Man', description: 'Collect pellets and dodge ghosts across 15 maze stages.', to: '/games/pacman' },
} as const;

export type GameId = keyof typeof gameCatalog;
