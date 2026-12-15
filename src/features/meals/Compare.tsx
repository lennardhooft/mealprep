import { Link, useSearchParams } from 'react-router-dom';
import { Columns3 } from 'lucide-react';
import { Screen } from '../../app/nav';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { GoalBadge } from '../../components/kit';
import { EmptyState } from '../../components/ui';
import { checkGoal } from '../../lib/calc';
import { date, kcal, KIND_LABEL, num } from '../../lib/format';

/** Twee of drie meals naast elkaar. */
export function Compare() {
  const [params] = useSearchParams();
  const { mealById } = useStore();
  const { goalFor } = useBasics();
  const views = (params.get('ids') ?? '')
    .split(',')
    .map((id) => mealById.get(id))
    .filter((v): v is NonNullable<typeof v> => !!v)
    .slice(0, 3);

  if (views.length < 2) {
    return (
      <Screen title="Vergelijken" back={{ label: 'Meals', to: '/meals' }}>
        <EmptyState icon={<Columns3 size={26} />} title="Kies minstens 2 meals" text="Ga terug naar Meals, tik op Vergelijken en kies 2 of 3 meals." />
      </Screen>
    );
  }

  const rows: { label: string; cell: (v: (typeof views)[number]) => React.ReactNode }[] = [
    { label: 'Kcal per portie', cell: (v) => <strong className="num">{kcal(v.perPortion.kcal)}</strong> },
    { label: 'Eiwit', cell: (v) => <strong className="num">{num(v.perPortion.protein, 1)} g</strong> },
    { label: 'Vet', cell: (v) => <span className="num">{num(v.perPortion.fat, 1)} g</span> },
    { label: 'Koolhydraten', cell: (v) => <span className="num">{num(v.perPortion.carbs, 1)} g</span> },
    { label: 'Doel', cell: (v) => checkGoal(v.perPortion, goalFor(v.meal.kind)) ? <GoalBadge result={checkGoal(v.perPortion, goalFor(v.meal.kind))} /> : 'Geen doel' },
    { label: 'Soort', cell: (v) => KIND_LABEL[v.meal.kind] },
    { label: 'Type', cell: (v) => v.meal.type ?? '–' },
    { label: 'Eiwitbron', cell: (v) => v.meal.protein_source ?? '–' },
    { label: 'Smaak', cell: (v) => v.meal.flavor ?? '–' },
    { label: 'Porties per batch', cell: (v) => <span className="num">{num(v.meal.portions_per_batch, 1)}</span> },
    { label: 'In vriezer', cell: (v) => <span className="num">{v.inFreezer}</span> },
    { label: 'Score', cell: (v) => (v.meal.score != null ? `${v.meal.score}/5` : '–') },
    { label: 'Laatst gegeten', cell: (v) => (v.lastEaten ? date(v.lastEaten) : 'Nog nooit') },
  ];

  return (
    <Screen title="Vergelijken" back={{ label: 'Meals', to: '/meals' }} wide>
      <div className="compare" style={{ ['--cols' as string]: views.length }}>
        <div className="compare__row compare__row--head">
          <span />
          {views.map((v) => (
            <Link key={v.meal.id} to={`/meals/${v.meal.id}`} className="compare__name">
              {v.meal.name}
            </Link>
          ))}
        </div>
        {rows.map((r) => (
          <div className="compare__row" key={r.label}>
            <span className="compare__label">{r.label}</span>
            {views.map((v) => (
              <span key={v.meal.id}>{r.cell(v)}</span>
            ))}
          </div>
        ))}
      </div>
    </Screen>
  );
}
