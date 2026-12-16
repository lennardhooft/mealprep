import { useCallback, useRef } from 'react';
import { useStore, type MealView } from './Store';
import { newOpId } from './derive';
import { useToast } from '../components/toast';
import { scaleMacros, todayISO } from '../lib/calc';
import * as db from '../lib/db';
import { isLocalLog, isNetworkError, opIdOfLocalLog } from '../lib/offline';

/** "Niet meer als gegeten tellen": in de database, of uit de wachtrij als het nog niet verstuurd is. */
export function useUndoEaten() {
  const { refresh, dropQueued } = useStore();
  return useCallback(
    async (logId: string) => {
      if (isLocalLog(logId)) {
        await dropQueued(opIdOfLocalLog(logId));
        return;
      }
      await db.undoEaten(logId);
      await refresh();
    },
    [refresh, dropQueued],
  );
}

/**
 * "Opgegeten": vriezer, log en planning samen aangepast in één databasefunctie.
 * Een tweede tik terwijl de eerste nog loopt, doet niets; de database telt dezelfde id ook maar één keer.
 * Offline komt het in de wachtrij en wordt het verstuurd zodra er weer verbinding is.
 * Daarna kort "Maak ongedaan".
 */
export function useEat() {
  const { refresh, enqueue } = useStore();
  const undo = useUndoEaten();
  const toast = useToast();
  const busy = useRef(new Set<string>());

  return useCallback(
    async (opts: { view: MealView; portions?: number; fromFreezer: boolean; planEntryId?: string | null; on?: string; lockKey?: string }) => {
      const key = opts.lockKey ?? opts.planEntryId ?? opts.view.meal.id;
      if (busy.current.has(key)) return false;
      busy.current.add(key);
      const portions = opts.portions ?? 1;
      const m = scaleMacros(opts.view.perPortion, portions);
      const opId = newOpId();
      const input = {
        opId,
        mealId: opts.view.meal.id,
        on: opts.on ?? todayISO(),
        portions,
        kcal: m.kcal,
        protein: m.protein,
        fromFreezer: opts.fromFreezer,
        planEntryId: opts.planEntryId ?? null,
      };
      const undoAction = (logId: string) => ({
        label: 'Maak ongedaan',
        onClick: async () => {
          try {
            await undo(logId);
            toast('Ongedaan gemaakt');
          } catch (e) {
            toast((e as Error).message);
          }
        },
      });
      try {
        let logId: string;
        try {
          const log = await db.markEaten(input);
          logId = log.id;
          await refresh();
          toast(`${opts.view.meal.name} opgegeten`, { action: undoAction(logId) });
        } catch (e) {
          if (!isNetworkError(e)) throw e;
          await enqueue({ kind: 'eat', id: opId, at: Date.now(), input });
          logId = `local-${opId}`;
          toast(`${opts.view.meal.name} opgegeten. Je bent offline: dit wordt bewaard zodra je weer verbinding hebt.`, { action: undoAction(logId), ms: 6000 });
        }
        return true;
      } catch (e) {
        toast((e as Error).message, { ms: 5000 });
        return false;
      } finally {
        // nog even vasthouden: een snelle tweede tik op dezelfde knop telt niet
        window.setTimeout(() => busy.current.delete(key), 800);
      }
    },
    [refresh, enqueue, undo, toast],
  );
}
