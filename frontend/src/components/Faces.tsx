import { Check } from 'lucide-react';
import type { PlayerRef } from '../lib/types';
import { PlayerBadge } from './ui';

/** The family as a row of faces to tap. A chosen one is lit and ticked. */
export function Faces({ players, chosen, onPick, label, verb = 'Velg' }: {
  players: PlayerRef[]; chosen: (id: number) => boolean; onPick: (id: number) => void; label: string;
  /** What a tap does, for screen readers: "Velg Kari", "Legg til Kari". */
  verb?: string;
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(4.4rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))]">
      {players.map((player) => {
        const on = chosen(player.id);
        return (
          <button key={player.id} type="button" aria-pressed={on} aria-label={`${verb} ${player.displayName}`} onClick={() => onPick(player.id)}
            className={`press flex min-h-24 flex-col items-center gap-1.5 rounded-2xl px-1 pb-2 pt-2.5 text-center font-bold leading-tight ${on ? 'bg-ivory text-ink' : 'bg-raise hover:bg-raise-2'}`}>
            <span className="relative">
              <PlayerBadge player={player} className="h-12 w-12" />
              {on && <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-win text-white shadow-[0_0_0_2px_var(--color-ivory)]"><Check size={15} strokeWidth={4} aria-hidden="true" /></span>}
            </span>
            <span className={`line-clamp-2 max-w-full hyphens-manual [overflow-wrap:break-word] ${player.displayName.length > 7 ? 'text-sm' : 'text-base'}`}>{player.displayName}</span>
          </button>
        );
      })}
    </div>
  );
}
