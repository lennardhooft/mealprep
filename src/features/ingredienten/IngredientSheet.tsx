import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Sheet, SelectField } from '../../components/kit';
import { Notice, NumberField, TextField } from '../../components/ui';
import { useToast } from '../../components/toast';
import { useBasics } from '../../app/AppData';
import { useStore } from '../../app/Store';
import { labelCheck } from '../../lib/calc';
import { kcal } from '../../lib/format';
import * as db from '../../lib/db';
import type { IngredientRow } from '../../lib/database.types';

type Form = {
  name: string;
  department: string | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  grams_per_piece: number | null;
  always_in_house: boolean;
  note: string;
};

const empty = (name = ''): Form => ({ name, department: null, kcal: null, protein: null, fat: null, carbs: null, grams_per_piece: null, always_in_house: false, note: '' });

/**
 * Ingrediënt toevoegen of aanpassen, met waarden per 100 g.
 * Wijkt kcal sterk af van 4 × eiwit + 4 × koolhydraten + 9 × vet, dan een zachte waarschuwing: bewaren mag altijd.
 */
export function IngredientSheet({
  open,
  onClose,
  ingredient,
  initialName,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  ingredient?: IngredientRow | null;
  initialName?: string;
  onSaved?: (row: IngredientRow) => void;
}) {
  const { optionsOf } = useBasics();
  const { patch, meals } = useStore();
  const toast = useToast();
  const [f, setF] = useState<Form>(empty());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setF(
      ingredient
        ? {
            name: ingredient.name,
            department: ingredient.department,
            kcal: Number(ingredient.kcal),
            protein: Number(ingredient.protein),
            fat: Number(ingredient.fat),
            carbs: Number(ingredient.carbs),
            grams_per_piece: ingredient.grams_per_piece,
            always_in_house: !!ingredient.always_in_house,
            note: ingredient.note ?? '',
          }
        : empty(initialName ?? ''),
    );
  }, [open, ingredient, initialName]);

  const usedIn = ingredient ? meals.filter((m) => m.lines.some((l) => l.ingredient_id === ingredient.id)) : [];
  const check = labelCheck({ kcal: f.kcal ?? 0, protein: f.protein ?? 0, fat: f.fat ?? 0, carbs: f.carbs ?? 0 });
  const showCheck = f.kcal != null && (f.protein != null || f.fat != null || f.carbs != null) && check.off;

  async function save() {
    if (!f.name.trim()) {
      setError('Geef het ingrediënt een naam.');
      return;
    }
    if (f.kcal == null) {
      setError('Vul de kcal per 100 g in (0 mag).');
      return;
    }
    setBusy(true);
    setError(null);
    const input: db.IngredientInput = {
      name: f.name.trim(),
      department: f.department,
      kcal: f.kcal,
      protein: f.protein ?? 0,
      fat: f.fat ?? 0,
      carbs: f.carbs ?? 0,
      grams_per_piece: f.grams_per_piece,
      always_in_house: f.always_in_house,
      note: f.note.trim() || null,
    };
    try {
      const row = ingredient ? await db.updateIngredient(ingredient.id, input) : await db.createIngredient(input);
      patch((d) => ({
        ...d,
        ingredients: ingredient ? d.ingredients.map((i) => (i.id === row.id ? row : i)) : [...d.ingredients, row].sort((a, b) => a.name.localeCompare(b.name, 'nl')),
      }));
      toast(ingredient ? 'Ingrediënt opgeslagen' : `${row.name} toegevoegd`);
      onSaved?.(row);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!ingredient) return;
    setBusy(true);
    try {
      await db.deleteIngredient(ingredient.id);
      patch((d) => ({ ...d, ingredients: d.ingredients.filter((i) => i.id !== ingredient.id) }));
      toast(`${ingredient.name} verwijderd`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={ingredient ? 'Ingrediënt aanpassen' : 'Nieuw ingrediënt'}
      footer={
        <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={busy}>
          {busy ? 'Bezig met bewaren…' : 'Ingrediënt bewaren'}
        </button>
      }
    >
      <TextField label="Naam" value={f.name} onChange={(name) => setF({ ...f, name })} autoFocus={!ingredient} />
      <SelectField
        label="Afdeling in de winkel"
        value={f.department}
        onChange={(department) => setF({ ...f, department })}
        empty="Geen afdeling"
        options={optionsOf('department').map((v) => ({ value: v, label: v }))}
      />
      <p className="section-title">Per 100 g (van je etiket)</p>
      <div className="grid-2">
        <NumberField label="Kcal" unit="kcal" value={f.kcal} onChange={(kcal) => setF({ ...f, kcal })} required />
        <NumberField label="Eiwit" unit="g" value={f.protein} onChange={(protein) => setF({ ...f, protein })} />
        <NumberField label="Vet" unit="g" value={f.fat} onChange={(fat) => setF({ ...f, fat })} />
        <NumberField label="Koolhydraten" unit="g" value={f.carbs} onChange={(carbs) => setF({ ...f, carbs })} />
      </div>
      {showCheck && (
        <Notice tone="warn">
          <p className="small">
            Klopt het etiket? Uit eiwit, koolhydraten en vet verwacht je ongeveer {kcal(check.expected)} kcal. Vezels en afronding geven wat verschil, je
            kunt gewoon bewaren.
          </p>
        </Notice>
      )}
      <NumberField
        label="Gram per stuk"
        unit="g"
        value={f.grams_per_piece}
        onChange={(grams_per_piece) => setF({ ...f, grams_per_piece })}
        hint="Optioneel. Dan toont de boodschappenlijst ook ongeveer hoeveel stuks."
        min={0.01}
      />
      <label className="check-row">
        <input type="checkbox" checked={f.always_in_house} onChange={(e) => setF({ ...f, always_in_house: e.target.checked })} />
        <span>
          Altijd in huis
          <span className="small muted" style={{ display: 'block' }}>
            Zoals kruiden, zout of olie. Komt nooit op je boodschappenlijst.
          </span>
        </span>
      </label>
      <div className="field">
        <label className="field__label" htmlFor="ingr-note">
          Notitie
        </label>
        <textarea id="ingr-note" className="textarea" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Bv. merk of welk etiket" />
      </div>
      {error && <Notice tone="error">{error}</Notice>}

      {ingredient && (
        <div className="stack" style={{ marginTop: 'var(--s4)' }}>
          {usedIn.length > 0 ? (
            <Notice>
              <p className="small">
                Dit ingrediënt zit in {usedIn.length === 1 ? '1 meal' : `${usedIn.length} meals`}: {usedIn.map((m) => m.meal.name).join(', ')}. Daarom kun je het niet
                verwijderen. Een aangepast etiket werkt meteen door in die meals.
              </p>
            </Notice>
          ) : confirmDelete ? (
            <div className="stack">
              <p className="small">Wil je {ingredient.name} echt verwijderen?</p>
              <div className="grid-2">
                <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
                  Nee, houden
                </button>
                <button type="button" className="btn btn--danger" onClick={remove} disabled={busy}>
                  Ja, verwijderen
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn--danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={18} aria-hidden="true" />
              Ingrediënt verwijderen
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}
