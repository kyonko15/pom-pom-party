import type {
  AIDifficulty,
  CharacterId,
  MatchStartPayload,
  RoomStatePayload,
} from '@pom/shared';
import React, { useState } from 'react';
import { BattleArena } from './components/BattleArena';
import { LobbyModal } from './components/LobbyModal';
import { MainMenu } from './components/MainMenu';
import { OnlineBattleArena } from './components/OnlineBattleArena';
import { SoloPracticeView } from './components/SoloPracticeView';

type AppView = 'menu' | 'solo' | 'pve' | 'pvp_lobby' | 'pvp_battle';

export const App: React.FC = () => {
  const [view, setView] = useState<AppView>('menu');
  const [playerCharacter, setPlayerCharacter] = useState<CharacterId>('rean');
  const [selectedDifficulty, setSelectedDifficulty] = useState<AIDifficulty>('normal');

  // Online PvP session state
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(null);
  const [activeMatch, setActiveMatch] = useState<MatchStartPayload | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string>('');

  if (view === 'pve') {
    return (
      <BattleArena
        playerCharacter={playerCharacter}
        difficulty={selectedDifficulty}
        onExit={() => setView('menu')}
      />
    );
  }

  if (view === 'solo') {
    return (
      <SoloPracticeView
        initialCharacter={playerCharacter}
        onExit={() => setView('menu')}
      />
    );
  }

  if (view === 'pvp_battle' && activeMatch) {
    return (
      <OnlineBattleArena
        key={`${activeMatch.roomCode}-${activeMatch.round}-${activeMatch.seed}`}
        match={activeMatch}
        myPlayerId={myPlayerId}
        onNextMatch={(nextMatch) => setActiveMatch(nextMatch)}
        onReturnToLobby={(latestRoom) => {
          setActiveMatch(null);
          setRoomState(latestRoom);
          setView('pvp_lobby');
        }}
        onExitToMenu={() => {
          setActiveMatch(null);
          setRoomState(null);
          setView('menu');
        }}
      />
    );
  }

  if (view === 'pvp_lobby') {
    return (
      <LobbyModal
        initialCharacter={playerCharacter}
        initialRoomState={roomState}
        onSelectCharacter={setPlayerCharacter}
        onRoomStateChange={setRoomState}
        onMatchStart={(match, playerId) => {
          setActiveMatch(match);
          setMyPlayerId(playerId);
          setView('pvp_battle');
        }}
        onBackToMenu={() => {
          setRoomState(null);
          setView('menu');
        }}
      />
    );
  }

  return (
    <MainMenu
      playerCharacter={playerCharacter}
      onSelectPlayerCharacter={setPlayerCharacter}
      selectedDifficulty={selectedDifficulty}
      onSelectDifficulty={setSelectedDifficulty}
      onStartPvE={(diff) => {
        setSelectedDifficulty(diff);
        setView('pve');
      }}
      onStartSolo={() => setView('solo')}
      onOpenPvP={() => setView('pvp_lobby')}
    />
  );
};

export default App;
