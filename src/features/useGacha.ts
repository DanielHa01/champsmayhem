import { useCallback, useEffect, useState } from 'react';
import type { GameData } from '../engine/types.ts';
import { emptyGacha, exchangeStoredCards, GACHA_KEY, readGacha, type CardSelection, type CardTier } from './gacha.ts';

export function useGacha(data: GameData) {
  const read = useCallback(() => {
    try { return { store: readGacha(localStorage.getItem(GACHA_KEY), data), error: null }; }
    catch (error) { return { store: emptyGacha(data), error: error instanceof Error ? error.message : 'Saved exchanges could not be read.' }; }
  }, [data]);
  const [state, setState] = useState(read);
  useEffect(() => {
    const refresh = () => setState(read());
    const onStorage = (event: StorageEvent) => { if (event.key === GACHA_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', refresh);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', refresh); };
  }, [read]);
  const exchange = async (tier: CardTier, selection: CardSelection) => {
    if (state.error) throw new Error(state.error);
    try {
      const result = await exchangeStoredCards(localStorage, data, tier, selection, state.store);
      setState({ store: result.store, error: null });
      return result;
    } catch (error) {
      setState(read());
      throw error;
    }
  };
  return { ...state, exchange };
}
