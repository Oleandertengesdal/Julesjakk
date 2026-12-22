import { useEffect, useState } from 'react';
import { api, type ApiClient } from '../lib/api';

/**
 * Shown while the API client waits for a sleeping server (free hosting stops the server after a
 * quiet spell). Without it the first visitor of the day would stare at a spinner for a minute.
 */
export function WakeBanner({ client = api }: { client?: ApiClient }) {
  const [waking, setWaking] = useState(client.isWaking());
  useEffect(() => client.onWakingChange(setWaking), [client]);
  if (!waking) return null;
  return (
    <div role="status" className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-4">
      <p className="rise rounded-2xl bg-ivory px-5 py-3 font-bold text-ink shadow-[0_10px_30px_-8px_rgb(0_0_0/0.7)]">
        Serveren våkner etter en pause. Det kan ta opptil to minutter – siden fortsetter av seg selv.
      </p>
    </div>
  );
}
