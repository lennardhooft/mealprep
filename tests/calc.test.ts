// Controle van alle berekeningen met de waarden uit de opdracht (hoofdstuk 11).
// De recepten en voedingswaarden komen uit "Mijn meals v3.xlsx" en staan ALLEEN in tests/fixtures:
// ze komen nooit in de app of de database.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/excel-testdata.json';
import {
  addMonths,
  bestBefore,
  buildShopping,
  checkGoal,
  cookFor,
  dayRemaining,
  dayStatus,
  fillToTarget,
  fillingPerPortion,
  freezerStatus,
  labelCheck,
  lookupFrom,
  macrosPerPortion,
  mondayOf,
  needsFromPlan,
  parseDecimal,
  pickBatchToEat,
  portionsLeft,
  rankSuggestions,
  redistributeBatch,
  roundHalfAway,
  weekAverage,
  type IngredientValues,
  type RecipeLine,
} from '../src/lib/calc';

// ---- testgegevens opbouwen uit de Excel-extractie ----
type FxMeal = { portions: number; kind: string };
const fx = fixture as unknown as {
  meals: Record<string, FxMeal>;
  lines: { meal: string; ing: string; g: number; basis: string; maat: string | null }[];
  ingredients: Record<string, { afdeling: string; kcal: number; eiwit: number; vet: number; kh: number; perStuk: number | null }>;
};

const ingredients: IngredientValues[] = Object.entries(fx.ingredients).map(([name, v]) => ({
  id: name,
  kcal: v.kcal,
  protein: v.eiwit,
  fat: v.vet,
  carbs: v.kh,
  gramsPerPiece: v.perStuk,
}));
const ing = lookupFrom(ingredients);
const linesOf = (meal: string): RecipeLine[] =>
  fx.lines
    .filter((l) => l.meal === meal)
    .map((l) => ({ ingredientId: l.ing, amountG: l.g, basis: l.basis === 'Per portie' ? 'portion' : 'batch', measure: l.maat }));
const portionsOf = (meal: string) => fx.meals[meal].portions;
const perPortion = (meal: string) => macrosPerPortion(linesOf(meal), ing, portionsOf(meal));

const MAIN_GOAL = { maxKcal: 800, minProtein: 55 }; // hoofdmaaltijd in de Excel
const DAY_GOAL = { maxKcal: 1900, minProtein: 190 };

describe("macro's per portie (afwijking max. 0,1)", () => {
  const cases: [string, number, number, number, number, number][] = [
    ['Buffalo kip', 8, 800.2, 71.3, 32.4, 54.5],
    ['Kip saté', 8, 799.6, 64.3, 31.9, 60.5],
    ['Gehaktwrap (klassieker)', 7, 800.0, 58.9, 34.8, 59.3],
    ['Kip pesto pasta', 4, 786.3, 63.0, 20.5, 83.3],
  ];
  for (const [meal, portions, kcal, protein, fat, carbs] of cases) {
    it(meal, () => {
      expect(portionsOf(meal)).toBe(portions);
      const m = perPortion(meal);
      expect(Math.abs(m.kcal - kcal)).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(Math.abs(m.protein - protein)).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(Math.abs(m.fat - fat)).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(Math.abs(m.carbs - carbs)).toBeLessThanOrEqual(0.1 + 1e-9);
      expect(checkGoal(m, MAIN_GOAL)).toBe('ok');
    });
  }
});

describe('dezelfde batch buffalo kip anders verdelen', () => {
  const cases: [number, number, number, string][] = [
    [7, 869, 80, 'te_veel_kcal'],
    [9, 746, 64, 'ok'],
    [11, 668, 54, 'te_weinig_eiwit'],
  ];
  for (const [portions, kcal, protein, result] of cases) {
    it(`${portions} porties`, () => {
      const m = redistributeBatch(linesOf('Buffalo kip'), ing, portions);
      expect(roundHalfAway(m.kcal)).toBe(kcal);
      expect(roundHalfAway(m.protein)).toBe(protein);
      expect(checkGoal(m, MAIN_GOAL)).toBe(result);
    });
  }
  it('met het oorspronkelijke aantal geeft het dezelfde portie', () => {
    const a = redistributeBatch(linesOf('Buffalo kip'), ing, 8);
    const b = perPortion('Buffalo kip');
    expect(a.kcal).toBeCloseTo(b.kcal, 9);
  });
});

describe('meer of minder koken', () => {
  it('dezelfde portie, totalen × porties; de wrap blijft 1 per portie', () => {
    const r = cookFor(linesOf('Buffalo kip'), ing, 8, 4);
    expect(r.perPortion.kcal).toBeCloseTo(perPortion('Buffalo kip').kcal, 9);
    expect(r.total.kcal).toBeCloseTo(perPortion('Buffalo kip').kcal * 4, 9);
    const wrap = r.lines.find((l) => l.line.ingredientId.startsWith('Wrap'))!;
    const kip = r.lines.find((l) => l.line.ingredientId === 'Kipfilet')!;
    expect(wrap.totalG).toBe(400);
    expect(kip.totalG).toBe(760);
  });
  it('maat: per portie altijd, batch alleen bij de oorspronkelijke batch', () => {
    const at8 = cookFor(linesOf('Kip saté'), ing, 8, 8);
    const at4 = cookFor(linesOf('Kip saté'), ing, 8, 4);
    const soja8 = at8.lines.find((l) => l.line.ingredientId === 'Sojasaus')!;
    const soja4 = at4.lines.find((l) => l.line.ingredientId === 'Sojasaus')!;
    const wrap4 = at4.lines.find((l) => l.line.ingredientId.startsWith('Wrap'))!;
    expect(soja8.measure).toBe('±5 el');
    expect(soja4.measure).toBeNull();
    expect(wrap4.measure).toBe('1 stuk');
  });
});

describe('doel en afronding', () => {
  it('800,3 kcal haalt een maximum van 800, 800,5 niet', () => {
    expect(checkGoal({ kcal: 800.3, protein: 60 }, MAIN_GOAL)).toBe('ok');
    expect(checkGoal({ kcal: 800.5, protein: 60 }, MAIN_GOAL)).toBe('te_veel_kcal');
    expect(checkGoal({ kcal: 700, protein: 54.4 }, MAIN_GOAL)).toBe('te_weinig_eiwit');
    expect(checkGoal({ kcal: 700, protein: 54.5 }, MAIN_GOAL)).toBe('ok');
  });
  it('zonder doel geen oordeel', () => {
    expect(checkGoal({ kcal: 2000, protein: 0 }, null)).toBeNull();
    expect(checkGoal({ kcal: 2000, protein: 0 }, { maxKcal: null, minProtein: null })).toBeNull();
  });
});

describe('boodschappen voor 4 kip saté en 4 buffalo kip', () => {
  const meals = ['Kip saté', 'Buffalo kip'].map((m) => ({ id: m, portionsPerBatch: portionsOf(m), lines: linesOf(m) }));
  const shopIngs = Object.entries(fx.ingredients).map(([name, v]) => ({ id: name, name, department: v.afdeling, gramsPerPiece: v.perStuk }));
  const order = ['Wraps', 'Vlees', 'Zuivel', 'Groenten en fruit', 'Pasta en rijst', 'Blik en bokaal', 'Sauzen en olie', 'Noten en zaden', 'Kruiden', 'Andere'];
  const rows = buildShopping(
    [
      { mealId: 'Kip saté', portions: 4 },
      { mealId: 'Buffalo kip', portions: 4 },
    ],
    meals,
    shopIngs,
    order,
  );
  const g = (name: string) => rows.find((r) => r.name === name)!;
  it('gelijke ingrediënten opgeteld', () => {
    expect(g('Wrap (groot, 100 g)').grams).toBe(800);
    expect(g('Wrap (groot, 100 g)').pieces).toBe(8);
    expect(g('Kipfilet').grams).toBe(1520);
    expect(g('Light roomkaas').grams).toBe(200);
    expect(g('Light mozzarella').grams).toBe(100);
    expect(g('Cheddar').grams).toBe(153);
    expect(g('Pindakaas').grams).toBe(140);
    expect(g("Pinda's, ongezouten").grams).toBe(22.5);
  });
  it('gegroepeerd in de volgorde van de winkel', () => {
    const ranks = rows.map((r) => order.indexOf(r.department));
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(rows[0].department).toBe('Wraps');
  });
  it('bij week tellen vriezerporties niet mee', () => {
    const needs = needsFromPlan([
      { mealId: 'Kip saté', portions: 1, fromFreezer: false },
      { mealId: 'Kip saté', portions: 1, fromFreezer: true },
      { mealId: 'Buffalo kip', portions: 2, fromFreezer: false },
    ]);
    expect(needs).toEqual([
      { mealId: 'Kip saté', portions: 1 },
      { mealId: 'Buffalo kip', portions: 2 },
    ]);
  });
});

describe('dagtotaal', () => {
  it('1 kip saté + 1 kip pesto pasta + extra 200 kcal / 70 g eiwit', () => {
    const a = perPortion('Kip saté');
    const b = perPortion('Kip pesto pasta');
    const total = { kcal: a.kcal + b.kcal + 200, protein: a.protein + b.protein + 70 };
    expect(roundHalfAway(total.kcal)).toBe(1786);
    expect(roundHalfAway(total.protein)).toBe(197);
    expect(dayStatus(total, DAY_GOAL)).toBe('op_schema');
    const rem = dayRemaining(total, DAY_GOAL);
    expect(roundHalfAway(rem.kcalLeft!)).toBe(114);
    expect(rem.proteinToGo).toBe(0);
  });
  it('lege dag of geen doel: geen status', () => {
    expect(dayStatus({ kcal: 0, protein: 0 }, DAY_GOAL)).toBeNull();
    expect(dayStatus({ kcal: 1000, protein: 50 }, null)).toBeNull();
  });
  it('weekgemiddelde telt alleen ingevulde dagen', () => {
    const avg = weekAverage([{ kcal: 1800, protein: 180 }, { kcal: 0, protein: 0 }, { kcal: 2000, protein: 200 }]);
    expect(avg).toEqual({ kcal: 1900, protein: 190, days: 2 });
    expect(weekAverage([{ kcal: 0, protein: 0 }])).toBeNull();
  });
});

describe('vriezer', () => {
  it('kip saté ingevroren op 25/09/2026, 3 maanden: best vóór 25/12/2026', () => {
    expect(bestBefore('2026-09-25', 3)).toBe('2026-12-25');
  });
  it('op 16/12/2026 is de status "Eerst opeten", en van 4 porties met 3 opgegeten blijft er 1', () => {
    const left = portionsLeft({ count: 4, eaten: 3 });
    expect(left).toBe(1);
    expect(freezerStatus('2026-12-25', '2026-12-16', left)).toBe('eerst_opeten');
  });
  it('andere statussen', () => {
    expect(freezerStatus('2026-12-15', '2026-12-16', 2)).toBe('over_datum');
    expect(freezerStatus('2027-02-01', '2026-12-16', 2)).toBe('goed');
    expect(freezerStatus('2027-02-01', '2026-12-16', 0)).toBe('op');
    expect(freezerStatus('2027-01-06', '2026-12-16', 1)).toBe('eerst_opeten'); // precies 21 dagen
    expect(freezerStatus('2027-01-07', '2026-12-16', 1)).toBe('goed'); // 22 dagen
  });
  it('maandeinden kloppen (zoals EDATE)', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-12-31', 12)).toBe('2027-12-31');
  });
  it('"Opgegeten" neemt de oudste batch die nog niet over datum is', () => {
    const batches = [
      { id: 'oud-over-datum', mealId: 'x', frozenOn: '2026-08-01', count: 4, eaten: 0 },
      { id: 'oud', mealId: 'x', frozenOn: '2026-10-01', count: 4, eaten: 0 },
      { id: 'nieuw', mealId: 'x', frozenOn: '2026-11-15', count: 4, eaten: 0 },
      { id: 'leeg', mealId: 'x', frozenOn: '2026-09-20', count: 2, eaten: 2 },
    ];
    expect(pickBatchToEat(batches, 3, '2026-12-16')?.id).toBe('oud');
  });
});

describe('overige functies', () => {
  it('vulling per portie', () => {
    expect(fillingPerPortion(2000, 8)).toBe(250);
    expect(fillingPerPortion(0, 8)).toBeNull();
  });
  it('vul aan tot doel', () => {
    const lines = linesOf('Kip pesto pasta');
    const grana = ingredients.find((i) => i.id === 'Grana Padano')!;
    const r = fillToTarget(lines, ing, 4, grana, 'batch', 800);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.after.kcal).toBeCloseTo(800, 6);
      expect(r.addTotalG).toBeCloseTo(r.addPerPortionG * 4, 9);
    }
    const tooMuch = fillToTarget(lines, ing, 4, grana, 'batch', 700);
    expect(tooMuch.ok).toBe(false);
    if (!tooMuch.ok) expect(tooMuch.reason).toBe('al_genoeg');
  });
  it('komma en punt worden allebei aanvaard', () => {
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal('12.5')).toBe(12.5);
    expect(parseDecimal(' 1.234,5 ')).toBe(1234.5);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
  });
  it('etiketcontrole', () => {
    expect(labelCheck({ kcal: 165, protein: 31, fat: 3.6, carbs: 0 }).off).toBe(false);
    expect(labelCheck({ kcal: 500, protein: 31, fat: 3.6, carbs: 0 }).off).toBe(true);
  });
  it('de week begint op maandag', () => {
    expect(mondayOf('2026-12-16')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
  });
  it('voorstel: eerst wat op moet, dan het langst niet gegeten, nooit over datum', () => {
    const r = rankSuggestions([
      { mealId: 'a', status: 'goed', bestBefore: '2027-03-01', lastEaten: '2026-12-01' },
      { mealId: 'b', status: 'goed', bestBefore: '2027-03-01', lastEaten: null },
      { mealId: 'c', status: 'eerst_opeten', bestBefore: '2026-12-25', lastEaten: '2026-12-15' },
      { mealId: 'd', status: 'over_datum', bestBefore: '2026-12-01', lastEaten: null },
      { mealId: 'e', status: 'op', bestBefore: '2027-03-01', lastEaten: null },
    ]);
    expect(r.map((x) => x.mealId)).toEqual(['c', 'b', 'a']);
  });
});
