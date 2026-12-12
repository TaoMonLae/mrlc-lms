import { GameLaunch } from '../GameLaunch';
import { SnakeProvider } from './context/SnakeContext';
import GameSelect from './components/GameSelect';

export default function SnakeSelectPage() {
  return (
    <SnakeProvider>
      <GameLaunch game="snake">
        <GameSelect />
      </GameLaunch>
    </SnakeProvider>
  );
}
