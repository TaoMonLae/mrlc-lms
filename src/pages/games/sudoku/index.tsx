import { GameLaunch } from '../GameLaunch';
import SudokuDataGate from './SudokuDataGate';
import GameSelect from './GameSelect';

export default function SudokuSelectPage() {
  return (
    <GameLaunch game="sudoku">
      <SudokuDataGate>
        <GameSelect />
      </SudokuDataGate>
    </GameLaunch>
  );
}
