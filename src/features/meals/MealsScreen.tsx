import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, Columns3, Heart, Plus, Search, Snowflake, Star, Utensils } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore, type MealView } from '../../app/Store';
import { Chip, GoalBadge, SelectField } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import { checkGoal } from '../../lib/calc';
import { date, kcal, KIND_LABEL, KINDS, num } from '../../lib/format';
import type { MealKind } from '../../lib/database.types';

type SortKey = 'naam' | 'kcal' | 'eiwit' | 'score' | 'gegeten';
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'naam', label: 'Naam' },
  { value: 'kcal', label: 'Kcal (laag eerst)' },
  { value: 'eiwit', label: 'Eiwit (hoog eerst)' },
  { value: 'score', label: 'Score (hoog eerst)' },
  { value: 'gegeten', label: 'Laatst gegeten' },
];

export function MealsScreen() {
  const { meals } = useStore();
  const { goalFor, optionsOf } = useBasics();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [compare, setCompare] = useState<string[] | null>(null);

  const q = params.get('q') ?? '';
  const type = params.get('type');
  const protein = params.get('eiwit');
  const kind = params.get('soort') as MealKind | null;
  const onlyFreezer = params.get('vriezer') === '1';
  const onlyFav = params.get('fav') === '1';
  const onlyGoal = params.get('doel') === '1';
  const archived = params.get('archief') === '1';
  const sort = (params.get('sort') as SortKey) || 'naam';

  // Filters staan in het adres: terug brengt je naar dezelfde lijst met dezelfde filters.
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value == null || value === '') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const res = meals.filter((m) => {
      if (m.meal.archived !== archived) return false;
      if (type && m.meal.type !== type) return false;
      if (protein && m.meal.protein_source !== protein) return false;
      if (kind && m.meal.kind !== kind) return false;
      if (onlyFreezer && m.inFreezer <= 0) return false;
      if (onlyFav && !m.meal.favorite) return false;
      if (onlyGoal && checkGoal(m.perPortion, goalFor(m.meal.kind)) !== 'ok') return false;
      if (words.length) {
        const hay = `${m.meal.name} ${m.meal.flavor ?? ''} ${m.ingredientNames}`.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const by: Record<SortKey, (a: MealView, b: MealView) => number> = {
      naam: (a, b) => a.meal.name.localeCompare(b.meal.name, 'nl'),
      kcal: (a, b) => a.perPortion.kcal - b.perPortion.kcal,
      eiwit: (a, b) => b.perPortion.protein - a.perPortion.protein,
      score: (a, b) => (b.meal.score ?? 0) - (a.meal.score ?? 0),
      gegeten: (a, b) => (b.lastEaten ?? '').localeCompare(a.lastEaten ?? ''),
    };
    return res.sort((a, b) => by[sort](a, b) || a.meal.name.localeCompare(b.meal.name, 'nl'));
  }, [meals, q, type, protein, kind, onlyFreezer, onlyFav, onlyGoal, archived, sort, goalFor]);

  const activeCount = meals.filter((m) => !m.meal.archived).length;
  const archivedCount = meals.length - activeCount;
  const filtersOn = !!(q || type || protein || kind || onlyFreezer || onlyFav || onlyGoal);

  const toggleCompare = (id: string) =>
    setCompare((c) => {
      const cur = c ?? [];
      return cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 3 ? cur : [...cur, id];
    });

  return (
    <Screen
      title="Meals"
      main
      actions={
        <Link to="/ingredienten" state={{ backLabel: 'Meals' }} className="btn btn--ghost" style={{ minHeight: 44, padding: '0 8px' }}>
          Ingrediënten
        </Link>
      }
    >
      {activeCount === 0 && !archived ? (
        <EmptyState
          icon={<Utensils size={26} />}
          title="Nog geen meals"
          text="Hier staan al je meals met kcal en eiwit per portie. Voeg je eerste meal toe met zijn ingrediënten."
        >
          <Link to="/meals/nieuw" className="btn btn--primary">
            <Plus size={18} aria-hidden="true" />
            Meal toevoegen
          </Link>
          {archivedCount > 0 && (
            <button type="button" className="btn btn--ghost" onClick={() => set('archief', '1')}>
              Gearchiveerde meals bekijken ({archivedCount})
            </button>
          )}
        </EmptyState>
      ) : (
        <>
          <div className="stack">
            <Link to="/meals/nieuw" className="btn btn--primary btn--block">
              <Plus size={18} aria-hidden="true" />
              Meal toevoegen
            </Link>
            <label className="search">
              <span className="sr-only">Zoeken op naam of ingrediënt</span>
              <Search size={20} aria-hidden="true" />
              <input className="input" type="search" placeholder="Zoek op naam of ingrediënt" value={q} onChange={(e) => set('q', e.target.value)} />
            </label>
            <div className="chips" role="group" aria-label="Filters" style={{ flexWrap: 'wrap' }}>
              <Chip pressed={onlyFav} onClick={() => set('fav', onlyFav ? null : '1')}>
                Favoriet
              </Chip>
              <Chip pressed={onlyFreezer} onClick={() => set('vriezer', onlyFreezer ? null : '1')}>
                In vriezer
              </Chip>
              <Chip pressed={onlyGoal} onClick={() => set('doel', onlyGoal ? null : '1')}>
                Doel gehaald
              </Chip>
              {KINDS.map((k) => (
                <Chip key={k} pressed={kind === k} onClick={() => set('soort', kind === k ? null : k)}>
                  {KIND_LABEL[k]}
                </Chip>
              ))}
            </div>
            <div className="grid-2">
              <SelectField label="Type" value={type} onChange={(v) => set('type', v)} empty="Alle" options={optionsOf('type').map((v) => ({ value: v, label: v }))} />
              <SelectField
                label="Eiwitbron"
                value={protein}
                onChange={(v) => set('eiwit', v)}
                empty="Alle"
                options={optionsOf('protein').map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div className="toolbar">
              <SelectField label="Sorteren op" value={sort} onChange={(v) => set('sort', v === 'naam' ? null : v)} empty={null} options={SORTS} />
            </div>
            <div className="toolbar">
              <button type="button" className="btn" onClick={() => setCompare(compare ? null : [])} aria-pressed={compare != null}>
                <Columns3 size={18} aria-hidden="true" />
                {compare ? 'Stoppen met vergelijken' : 'Vergelijken'}
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => set('archief', archived ? null : '1')}>
                <Archive size={18} aria-hidden="true" />
                {archived ? 'Terug naar actieve meals' : `Archief (${archivedCount})`}
              </button>
            </div>
          </div>

          {compare && (
            <div className="notice" role="status">
              <div className="stack" style={{ flex: 1 }}>
                <p>Kies 2 of 3 meals om naast elkaar te zetten. Gekozen: {compare.length}.</p>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={compare.length < 2}
                  onClick={() => navigate(`/meals/vergelijk?ids=${compare.join(',')}`)}
                >
                  Vergelijk {compare.length >= 2 ? compare.length : ''} meals
                </button>
              </div>
            </div>
          )}

          <p className="small muted" aria-live="polite">
            {list.length === 1 ? '1 meal' : `${list.length} meals`}
            {archived ? ' in het archief' : ''}
          </p>

          {list.length === 0 ? (
            <EmptyState
              icon={<Search size={26} />}
              title="Niets gevonden"
              text={filtersOn ? 'Geen meal past bij deze zoekopdracht en filters. Zet een filter uit of zoek op iets anders.' : 'Hier is nog niets.'}
            />
          ) : (
            <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {list.map((m) => (
                <li key={m.meal.id}>
                  {compare ? (
                    <label className="list-row" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={compare.includes(m.meal.id)}
                        disabled={!compare.includes(m.meal.id) && compare.length >= 3}
                        onChange={() => toggleCompare(m.meal.id)}
                        style={{ width: 22, height: 22, accentColor: 'var(--primary)' }}
                      />
                      <MealRowContent m={m} goal={checkGoal(m.perPortion, goalFor(m.meal.kind))} />
                    </label>
                  ) : (
                    <Link to={`/meals/${m.meal.id}`} className="list-row">
                      <MealRowContent m={m} goal={checkGoal(m.perPortion, goalFor(m.meal.kind))} />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Screen>
  );
}

function MealRowContent({ m, goal }: { m: MealView; goal: ReturnType<typeof checkGoal> }) {
  return (
    <>
      <span className="list-row__main">
        <span className="list-row__title">
          {m.meal.name}
          {m.meal.favorite && (
            <Heart size={15} aria-label="favoriet" style={{ display: 'inline', marginLeft: 6, verticalAlign: '-2px', color: 'var(--accent)', fill: 'currentColor' }} />
          )}
        </span>
        <span className="meta">
          {m.meal.flavor && <span>{m.meal.flavor}</span>}
          {m.inFreezer > 0 && (
            <span>
              <Snowflake size={14} aria-hidden="true" />
              {m.inFreezer} in vriezer
            </span>
          )}
          {m.meal.score != null && (
            <span>
              <Star size={14} aria-hidden="true" />
              {m.meal.score}/5
            </span>
          )}
          {m.lastEaten && <span>gegeten {date(m.lastEaten)}</span>}
        </span>
        <GoalBadge result={goal} />
      </span>
      <span className="list-row__end">
        <span className="list-row__kcal">
          <strong>{kcal(m.perPortion.kcal)}</strong> <span className="small muted">kcal</span>
        </span>
        <span className="small">{num(m.perPortion.protein, 0)} g eiwit</span>
      </span>
    </>
  );
}
