import { useCallback, useRef } from 'react';
import { useStore, type MealView } from './Store';
import { newOpId } from './derive';
import { useToast } from '../components/toast';
import { scaleMacros, todayISO } from '../lib/calc';
import * as db from '../lib/db';

/**
 * "Opgegeten": vriezer, log en planning samen aangepast in één databasefunctie.
 * Een tweede tik terwijl de eerste nog loopt, doet niets; de database telt dezelfde id ook maar één keer.
 * Daarna kort "Maak ongedaan".
 */
export function useEat() {
  const { refresh, patch } = useStore();
  const toast = useToast();
  const busy = useRef(new Set<string>());

  return useCallback(
    async (opts: { view: MealView; portions?: number; fromFreezer: boolean; planEntryId?: string | null; on?: string; lockKey?: string }) => {
      const key = opts.lockKey ?? opts.planEntryId ?? opts.view.meal.id;
      if (busy.current.has(key)) return false;
      busy.current.add(key);
      const portions = opts.portions ?? 1;
      const m = scaleMacros(opts.view.perPortion, portions);
      try {
        const log = await db.markEaten({
          opId: newOpId(),
          mealId: opts.view.meal.id,
          on: opts.on ?? todayISO(),
          portions,
          kcal: m.kcal,
          protein: m.protein,
          fromFreezer: opts.fromFreezer,
          planEntryId: opts.planEntryId ?? null,
        });
        await refresh();
        toast(`${opts.view.meal.name} opgegeten`, {
          action: {
            label: 'Maak ongedaan',
            onClick: async () => {
              try {
                await db.undoEaten(log.id);
                await refresh();
                toast('Ongedaan gemaakt');
              } catch (e) {
                toast((e as Error).message);
              }
            },
          },
        });
        return true;
      } catch (e) {
        toast((e as Error).message, { ms: 5000 });
        return false;
      } finally {
        // nog even vasthouden: een snelle tweede tik op dezelfde knop telt niet
        window.setTimeout(() => busy.current.delete(key), 800);
      }
    },
    [refresh, patch, toast],
  );
}
