import { ArrowLeftRight } from 'lucide-react';
import type { PlayerRef } from '../lib/types';
import { Faces } from './Faces';
import { Piece } from './Pieces';
import { PlayerBadge } from './ui';

type Id = number | '';

/**
 * Who sits where: two chairs, and the family underneath. One tap on a face puts them in the empty chair, or in
 * the opponent's when both are taken. A chair can also be opened as a list, to change just that one.
 */
export function Seats({ players, white, black, onChange, me }: {
  players: PlayerRef[]; white: Id; black: Id; onChange: (white: Id, black: Id) => void;
  /** Somebody who is always one of the two (a player can only register their own games). They keep their chair, and only opponents are shown. */
  me?: number;
}) {
  function pick(id: number) {
    if (id === white) onChange('', black);
    else if (id === black) onChange(white, '');
    else if (white === '') onChange(id, black);
    else if (black === '' || black !== me) onChange(white, id);
    else onChange(id, black);
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="relative grid grid-cols-2 gap-3 sm:gap-4">
        <Seat label="Hvit" players={players} value={white} exclude={black} onChange={(id) => onChange(id, black)} />
        <Seat label="Svart" players={players} value={black} exclude={white} onChange={(id) => onChange(white, id)} />
        <button type="button" aria-label="Bytt farger" title="Bytt farger" onClick={() => onChange(black, white)}
          className="press key absolute left-1/2 top-1/2 z-10 -ml-6 -mt-6 grid h-12 w-12 place-items-center rounded-full bg-raise-2 hover:bg-[#32806a] [--key-edge:#143f30]">
          <ArrowLeftRight size={22} aria-hidden="true" />
        </button>
      </div>
      <Faces label={me ? 'Hvem spiller du mot?' : 'Hvem spiller?'} players={players.filter((p) => p.id !== me)} chosen={(id) => id === white || id === black} onPick={pick} />
    </div>
  );
}

/** One side of the board: the player's medallion on the colour they play, and the whole card opens the list. */
function Seat({ label, players, value, onChange, exclude }: { label: 'Hvit' | 'Svart'; players: PlayerRef[]; value: Id; onChange: (id: Id) => void; exclude: Id }) {
  const player = players.find((u) => u.id === value);
  const white = label === 'Hvit';
  return (
    <div className={`relative rounded-2xl shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_12px_24px_-14px_rgb(0_0_0/0.8)] has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-brass ${white ? 'bg-birch text-ink' : 'bg-[#2b1d12] text-ivory'}`}>
      <span aria-hidden="true" className="flex min-h-36 flex-col items-center justify-center gap-1.5 px-3 py-3 text-center sm:min-h-52">
        {player ? <PlayerBadge key={player.id} player={player} size="lg" className="rise sm:h-24 sm:w-24 sm:text-5xl" /> : <Piece code={white ? 'wK' : 'bK'} className="h-16 w-16 opacity-70 sm:h-24 sm:w-24" />}
        <span className="max-w-full">
          <span className="block font-display text-xl font-extrabold leading-tight [overflow-wrap:anywhere] sm:text-2xl">{player?.displayName ?? 'Velg under'}</span>
          <span className="text-sm opacity-70">{label}</span>
        </span>
      </span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')} className="absolute inset-0 h-full w-full opacity-0">
        <option value="">Velg spiller</option>
        {players.filter((u) => u.id !== exclude).map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
      </select>
    </div>
  );
}
