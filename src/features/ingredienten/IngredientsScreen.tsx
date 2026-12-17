import { useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Carrot, Plus, Search } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { SelectField } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import { kcal, num } from '../../lib/format';
import type { IngredientRow } from '../../lib/database.types';
import { IngredientSheet } from './IngredientSheet';

export function IngredientsScreen() {
  const { data, meals } = useStore();
  const { optionsOf } = useBasics();
  const loc = useLocation();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<IngredientRow | null>(null);
  const [creating, setCreating] = useState(false);
  const fromMeals = (loc.state as { backLabel?: string } | null)?.backLabel === 'Meals' || params.get('van') === 'meals';

  const q = params.get('q') ?? '';
  const dep = params.get('afdeling');
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (!value) next.delete(key);
    else next.set(key, value);
    if (fromMeals) next.set('van', 'meals');
    setParams(next, { replace: true });
  };

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of meals) for (const l of new Set(v.lines.map((x) => x.ingredient_id))) m.set(l, (m.get(l) ?? 0) + 1);
    return m;
  }, [meals]);

  const list = data.ingredients.filter((i) => {
    if (dep && (i.department ?? '') !== dep) return false;
    if (q && !i.name.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  return (
    <Screen title="Ingrediënten" back={fromMeals ? { label: 'Meals', to: '/meals' } : { label: 'Instellingen', to: '/instellingen' }}>
      {data.ingredients.length === 0 ? (
        <EmptyState
          icon={<Carrot size={26} />}
          title="Nog geen ingrediënten"
          text="Hier bewaar je je ingrediënten met de waarden per 100 g van het etiket. Je kunt ze ook aanmaken terwijl je een meal toevoegt."
        >
          <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
            <Plus size={18} aria-hidden="true" />
            Ingrediënt toevoegen
          </button>
        </EmptyState>
      ) : (
        <>
          <button type="button" className="btn btn--primary btn--block" onClick={() => setCreating(true)}>
            <Plus size={18} aria-hidden="true" />
            Ingrediënt toevoegen
          </button>
          <label className="search">
            <span className="sr-only">Zoek een ingrediënt</span>
            <Search size={20} aria-hidden="true" />
            <input className="input" type="search" placeholder="Zoek een ingrediënt" value={q} onChange={(e) => set('q', e.target.value)} />
          </label>
          <SelectField label="Afdeling" value={dep} onChange={(v) => set('afdeling', v)} empty="Alle afdelingen" options={optionsOf('department').map((v) => ({ value: v, label: v }))} />
          <p className="small muted">{list.length === 1 ? '1 ingrediënt' : `${list.length} ingrediënten`}, waarden per 100 g</p>
          {list.length === 0 ? (
            <EmptyState icon={<Search size={26} />} title="Niets gevonden" text="Geen ingrediënt past bij deze zoekopdracht. Probeer iets anders of zet de afdeling uit." />
          ) : (
            <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {list.map((i) => (
                <li key={i.id}>
                  <button type="button" className="list-row" onClick={() => setEditing(i)}>
                    <span className="list-row__main">
                      <span className="list-row__title">{i.name}</span>
                      <span className="meta">
                        <span>{i.department ?? 'Geen afdeling'}</span>
                        {i.always_in_house && <span>altijd in huis</span>}
                        {usage.get(i.id) ? <span>in {usage.get(i.id) === 1 ? '1 meal' : `${usage.get(i.id)} meals`}</span> : <span>nog in geen meal</span>}
                      </span>
                    </span>
                    <span className="list-row__end">
                      <span className="list-row__kcal">
                        <strong>{kcal(Number(i.kcal))}</strong> <span className="small muted">kcal</span>
                      </span>
                      <span className="small">{num(Number(i.protein), 1)} g eiwit</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <IngredientSheet open={creating} onClose={() => setCreating(false)} />
      <IngredientSheet open={!!editing} onClose={() => setEditing(null)} ingredient={editing} />
    </Screen>
  );
}
