import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Snowflake,
  Trash2,
} from "lucide-react";
import { Screen } from "../../app/nav";
import { useBasics } from "../../app/AppData";
import { useStore } from "../../app/Store";
import { useRemovePlanEntry } from "../../app/actions";
import {
  buildDay,
  MOMENTS,
  type DayData,
  type DayEntry,
} from "../../app/derive";
import { Chip, Sheet } from "../../components/kit";
import { EmptyState, Notice, NumberField } from "../../components/ui";
import { useToast } from "../../components/toast";
import { PlanSheet } from "./PlanSheet";
import { ExtraSheet } from "./ExtraSheet";
import {
  addDays,
  DAY_STATUS_LABEL,
  dayRemaining,
  dayStatus,
  mondayOf,
  weekAverage,
  type DayStatus,
} from "../../lib/calc";
import { date, kcal, MOMENT_LABEL, num, weekday } from "../../lib/format";
import * as db from "../../lib/db";
import type { Moment } from "../../lib/database.types";

export function DayStatusBadge({ status }: { status: DayStatus | null }) {
  if (!status) return null;
  return (
    <span
      className={`badge ${status === "op_schema" ? "badge--ok" : "badge--warn"}`}
    >
      {DAY_STATUS_LABEL[status]}
    </span>
  );
}

/** Waarschuwing als er meer uit de vriezer gepland staat dan er ligt (alleen wat nog niet gegeten is, vanaf vandaag). */
export function useFreezerShortage() {
  const { data, mealById, today } = useStore();
  return useMemo(() => {
    const need = new Map<string, number>();
    for (const e of data.plan)
      if (e.from_freezer && !e.eaten && e.day >= today)
        need.set(
          e.meal_id,
          (need.get(e.meal_id) ?? 0) + Math.ceil(Number(e.portions)),
        );
    return [...need]
      .map(([id, n]) => ({ view: mealById.get(id), need: n }))
      .filter((x) => x.view && x.need > x.view.inFreezer)
      .map((x) => ({
        name: x.view!.meal.name,
        need: x.need,
        have: x.view!.inFreezer,
      }));
  }, [data.plan, mealById, today]);
}

export function WeekScreen() {
  const { data, mealById, today, meals } = useStore();
  const { dayGoal } = useBasics();
  const [params, setParams] = useSearchParams();
  const monday = params.get("w") ?? mondayOf(today);
  const [adding, setAdding] = useState<{ day: string; moment?: Moment } | null>(
    null,
  );
  const [extraDay, setExtraDay] = useState<string | null>(null);
  const [editEntry, setEditEntry] = useState<DayEntry | null>(null);
  const [copyFrom, setCopyFrom] = useState<string | null>(null);
  const [copyWeek, setCopyWeek] = useState(false);
  const removeEntry = useRemovePlanEntry();
  const shortage = useFreezerShortage();

  const days = useMemo<DayData[]>(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        buildDay(
          addDays(monday, i),
          data.plan,
          data.extras,
          data.eaten,
          mealById,
        ),
      ),
    [monday, data.plan, data.extras, data.eaten, mealById],
  );
  const avg = weekAverage(days.map((d) => d.total));
  const go = (w: string) => {
    const p = new URLSearchParams(params);
    if (w === mondayOf(today)) p.delete("w");
    else p.set("w", w);
    setParams(p, { replace: true });
  };
  const hasMeals = meals.some((m) => !m.meal.archived);
  const prevHasPlan =
    data.plan.some((e) => e.day >= addDays(monday, -7) && e.day < monday) ||
    data.extras.some((x) => x.day >= addDays(monday, -7) && x.day < monday);

  if (!hasMeals && !data.plan.length) {
    return (
      <Screen title="Week" main>
        <EmptyState
          icon={<CalendarDays size={26} />}
          title="Je week is nog leeg"
          text="Hier plan je per dag je meals. Voeg eerst een meal toe om hem te kunnen plannen."
        >
          <Link to="/meals/nieuw" className="btn btn--primary">
            <Plus size={18} aria-hidden="true" />
            Meal toevoegen
          </Link>
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen title="Week" main wide>
      <div className="week-nav">
        <button
          type="button"
          className="icon-btn"
          onClick={() => go(addDays(monday, -7))}
          aria-label="Vorige week"
        >
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
        <div style={{ textAlign: "center" }}>
          <strong>
            {date(monday)} – {date(addDays(monday, 6))}
          </strong>
          {monday !== mondayOf(today) && (
            <button
              type="button"
              className="btn btn--ghost"
              style={{ minHeight: 32, display: "block", margin: "0 auto" }}
              onClick={() => go(mondayOf(today))}
            >
              Naar deze week
            </button>
          )}
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => go(addDays(monday, 7))}
          aria-label="Volgende week"
        >
          <ChevronRight size={24} aria-hidden="true" />
        </button>
      </div>

      <section className="card stack" aria-labelledby="weekgemiddelde">
        <h2 id="weekgemiddelde" className="section-title">
          Weekgemiddelde
        </h2>
        {avg ? (
          <p>
            <strong className="num" style={{ fontSize: "var(--fs-xl)" }}>
              {kcal(avg.kcal)}
            </strong>{" "}
            kcal · <strong className="num">{num(avg.protein, 0)}</strong> g
            eiwit{" "}
            <span className="muted small">
              over {avg.days}{" "}
              {avg.days === 1 ? "ingevulde dag" : "ingevulde dagen"}
              {dayGoal?.maxKcal != null
                ? `, doel ${kcal(dayGoal.maxKcal)} kcal`
                : ""}
            </span>
          </p>
        ) : (
          <p className="muted small">
            Nog niets gepland deze week. Het gemiddelde telt alleen dagen die je
            invult.
          </p>
        )}
      </section>

      {shortage.length > 0 && (
        <Notice tone="warn">
          <p className="small">
            Vanaf vandaag plan je meer uit de vriezer dan er ligt:{" "}
            {shortage
              .map((s) => `${s.name} (${s.need} gepland, ${s.have} in vriezer)`)
              .join(", ")}
            .
          </p>
        </Notice>
      )}

      {prevHasPlan && (
        <button type="button" className="btn" onClick={() => setCopyWeek(true)}>
          <Copy size={18} aria-hidden="true" />
          Vorige week kopiëren
        </button>
      )}

      <div className="week-grid">
        {days.map((d) => {
          const status = dayStatus(d.total, dayGoal);
          const rem = dayRemaining(d.total, dayGoal);
          const isToday = d.day === today;
          return (
            <section
              key={d.day}
              className={`card day${isToday ? " day--today" : ""}`}
              aria-labelledby={`dag-${d.day}`}
            >
              <header className="day__head">
                <h2 id={`dag-${d.day}`} className="day__title">
                  <span style={{ textTransform: "capitalize" }}>
                    {weekday(d.day)}
                  </span>{" "}
                  <span className="muted">{date(d.day).slice(0, 5)}</span>
                  {isToday && (
                    <span
                      className="badge badge--neutral"
                      style={{ marginLeft: 6 }}
                    >
                      Vandaag
                    </span>
                  )}
                </h2>
                <DayStatusBadge status={status} />
              </header>
              {MOMENTS.map((m) => {
                const list = d.entries.filter((e) => e.entry.moment === m);
                if (!list.length) return null;
                return (
                  <div key={m} className="day__moment">
                    <p className="day__label">{MOMENT_LABEL[m]}</p>
                    {list.map((e) => (
                      <div key={e.entry.id} className="day__entry-row">
                        <button
                          type="button"
                          className="day__entry"
                          onClick={() => setEditEntry(e)}
                        >
                          <span className="list-row__main">
                            <span className="list-row__title">
                              {e.view?.meal.name ?? "Verwijderde meal"}
                            </span>
                            <span className="meta">
                              {Number(e.entry.portions) !== 1 && (
                                <span>{num(e.entry.portions, 2)} porties</span>
                              )}
                              {e.entry.from_freezer && (
                                <span>
                                  <Snowflake size={13} aria-hidden="true" /> uit
                                  vriezer
                                </span>
                              )}
                              {e.entry.eaten && (
                                <span>
                                  <Check size={13} aria-hidden="true" /> gegeten
                                </span>
                              )}
                            </span>
                          </span>
                          <span className="num small">
                            {kcal(e.macros.kcal)} kcal
                          </span>
                        </button>
                        {!e.entry.eaten && (
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`${e.view?.meal.name ?? "Meal"} uit je planning halen`}
                            title="Uit je planning halen"
                            onClick={() =>
                              removeEntry(e.entry, e.view?.meal.name ?? "Meal")
                            }
                          >
                            <Trash2 size={18} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
              {d.extras.length > 0 && (
                <div className="day__moment">
                  <p className="day__label">Extra</p>
                  {d.extras.map((x) => (
                    <ExtraRow
                      key={x.id}
                      id={x.id}
                      name={x.name}
                      kcalV={Number(x.kcal)}
                      protein={Number(x.protein)}
                    />
                  ))}
                </div>
              )}
              {d.entries.length === 0 && d.extras.length === 0 && (
                <p className="small muted">Nog niets gepland.</p>
              )}
              {d.total.kcal > 0 && (
                <p className="day__total num">
                  <strong>{kcal(d.total.kcal)}</strong> kcal ·{" "}
                  <strong>{num(d.total.protein, 0)}</strong> g eiwit
                  {rem.kcalLeft != null && (
                    <span className="muted">
                      {" "}
                      ·{" "}
                      {rem.kcalLeft >= 0
                        ? `${kcal(rem.kcalLeft)} kcal over`
                        : `${kcal(-rem.kcalLeft)} kcal te veel`}
                    </span>
                  )}
                  {rem.proteinToGo != null && rem.proteinToGo > 0 && (
                    <span className="muted">
                      {" "}
                      · nog {num(rem.proteinToGo, 0)} g eiwit
                    </span>
                  )}
                </p>
              )}
              <div className="day__actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setAdding({ day: d.day })}
                >
                  <Plus size={16} aria-hidden="true" />
                  Meal
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setExtraDay(d.day)}
                >
                  <Plus size={16} aria-hidden="true" />
                  Extra
                </button>
                {(d.entries.length > 0 || d.extras.length > 0) && (
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => setCopyFrom(d.day)}
                  >
                    <Copy size={16} aria-hidden="true" />
                    Kopiëren
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <PlanSheet
        open={!!adding}
        onClose={() => setAdding(null)}
        day={adding?.day ?? today}
        moment={adding?.moment}
      />
      <ExtraSheet day={extraDay} onClose={() => setExtraDay(null)} />
      <EntrySheet entry={editEntry} onClose={() => setEditEntry(null)} />
      <CopyDaySheet from={copyFrom} onClose={() => setCopyFrom(null)} />
      <CopyWeekSheet
        open={copyWeek}
        monday={monday}
        onClose={() => setCopyWeek(false)}
      />
    </Screen>
  );
}

function ExtraRow({
  id,
  name,
  kcalV,
  protein,
}: {
  id: string;
  name: string;
  kcalV: number;
  protein: number;
}) {
  const { refresh, data } = useStore();
  const toast = useToast();
  return (
    <div className="day__entry">
      <span className="list-row__main">
        <span className="list-row__title">{name}</span>
        <span className="meta">
          <span>{num(protein, 0)} g eiwit</span>
        </span>
      </span>
      <span className="num small">{kcal(kcalV)} kcal</span>
      <button
        type="button"
        className="icon-btn"
        aria-label={`${name} verwijderen`}
        onClick={async () => {
          const x = data.extras.find((e) => e.id === id);
          try {
            await db.deleteExtra(id);
            await refresh();
            toast(`${name} verwijderd`, {
              action: x
                ? {
                    label: "Maak ongedaan",
                    onClick: async () => {
                      await db.addExtra(
                        x.day,
                        x.name,
                        Number(x.kcal),
                        Number(x.protein),
                      );
                      await refresh();
                    },
                  }
                : undefined,
            });
          } catch (e) {
            toast((e as Error).message);
          }
        }}
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

function EntrySheet({
  entry,
  onClose,
}: {
  entry: DayEntry | null;
  onClose: () => void;
}) {
  const { refresh } = useStore();
  const toast = useToast();
  const [portions, setPortions] = useState<number | null>(1);
  const [fromFreezer, setFromFreezer] = useState(false);
  const [moment, setMoment] = useState<Moment>("avondeten");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);
  if (entry && entry.entry.id !== lastId) {
    setLastId(entry.entry.id);
    setPortions(Number(entry.entry.portions));
    setFromFreezer(entry.entry.from_freezer);
    setMoment(entry.entry.moment);
    setError(null);
  }
  if (!entry)
    return (
      <Sheet open={false} onClose={onClose} title="">
        {null}
      </Sheet>
    );
  const e = entry.entry;

  async function save() {
    if (!portions || portions <= 0) {
      setError("Vul het aantal porties in (meer dan 0).");
      return;
    }
    setBusy(true);
    try {
      await db.updatePlanEntry(e.id, {
        portions,
        from_freezer: fromFreezer,
        moment,
      });
      await refresh();
      toast("Opgeslagen");
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await db.deletePlanEntry(e.id);
      await refresh();
      onClose();
      toast("Uit je planning gehaald", {
        action: {
          label: "Maak ongedaan",
          onClick: async () => {
            await db.addPlanEntries([
              {
                day: e.day,
                moment: e.moment,
                meal_id: e.meal_id,
                portions: Number(e.portions),
                from_freezer: e.from_freezer,
              },
            ]);
            await refresh();
          },
        },
      });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={!!entry}
      onClose={onClose}
      title={entry.view?.meal.name ?? "Geplande meal"}
      footer={
        e.eaten ? undefined : (
          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={save}
            disabled={busy}
          >
            Bewaren
          </button>
        )
      }
    >
      <p className="muted">
        {weekday(e.day)} {date(e.day)}
      </p>
      {e.eaten ? (
        <Notice>
          <p className="small">
            Deze meal is al gegeten. Wil je dat terugdraaien, tik dan op Vandaag
            op "Maak ongedaan" of haal hem daar opnieuw weg.
          </p>
        </Notice>
      ) : (
        <>
          <fieldset
            className="field"
            style={{ border: 0, padding: 0, margin: 0 }}
          >
            <legend className="field__label">Moment</legend>
            <div className="segmented">
              {MOMENTS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className="segmented__item"
                  aria-pressed={moment === m}
                  onClick={() => setMoment(m)}
                >
                  {MOMENT_LABEL[m]}
                </button>
              ))}
            </div>
          </fieldset>
          <NumberField
            label="Porties"
            value={portions}
            onChange={setPortions}
            min={0.25}
          />
          <label className="check-row">
            <input
              type="checkbox"
              checked={fromFreezer}
              onChange={(ev) => setFromFreezer(ev.target.checked)}
            />
            <Snowflake size={18} aria-hidden="true" />
            Uit de vriezer{" "}
            <span className="muted small">
              ({entry.view?.inFreezer ?? 0} liggen er)
            </span>
          </label>
          {entry.view && (
            <Link
              to={`/meals/${entry.view.meal.id}`}
              className="btn btn--ghost"
            >
              Receptkaart openen
            </Link>
          )}
          <button
            type="button"
            className="btn btn--danger"
            onClick={remove}
            disabled={busy}
          >
            <Trash2 size={18} aria-hidden="true" />
            Uit planning halen
          </button>
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </Sheet>
  );
}

/** Een dag kopiëren naar één of meer andere dagen. */
function CopyDaySheet({
  from,
  onClose,
}: {
  from: string | null;
  onClose: () => void;
}) {
  const { data, refresh } = useStore();
  const toast = useToast();
  const [targets, setTargets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [lastFrom, setLastFrom] = useState<string | null>(null);
  if (from && from !== lastFrom) {
    setLastFrom(from);
    setTargets([]);
  }
  const options = from
    ? Array.from({ length: 14 }, (_, i) => addDays(mondayOf(from), i)).filter(
        (d) => d !== from,
      )
    : [];
  async function copy() {
    if (!from || !targets.length) return;
    setBusy(true);
    try {
      const entries = data.plan.filter((e) => e.day === from);
      const extras = data.extras.filter((x) => x.day === from);
      await db.addPlanEntries(
        targets.flatMap((t) =>
          entries.map((e) => ({
            day: t,
            moment: e.moment,
            meal_id: e.meal_id,
            portions: Number(e.portions),
            from_freezer: e.from_freezer,
          })),
        ),
      );
      for (const t of targets)
        for (const x of extras)
          await db.addExtra(t, x.name, Number(x.kcal), Number(x.protein));
      await refresh();
      toast(
        targets.length === 1
          ? "Dag gekopieerd"
          : `Gekopieerd naar ${targets.length} dagen`,
      );
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open={!!from}
      onClose={onClose}
      title="Dag kopiëren"
      footer={
        <button
          type="button"
          className="btn btn--primary btn--block"
          disabled={!targets.length || busy}
          onClick={copy}
        >
          {targets.length > 1
            ? `Naar ${targets.length} dagen kopiëren`
            : "Kopiëren"}
        </button>
      }
    >
      {from && (
        <>
          <p className="muted">
            Kopieer alles van {weekday(from)} {date(from)} naar:
          </p>
          <div className="chips" style={{ flexWrap: "wrap" }}>
            {options.map((d) => (
              <Chip
                key={d}
                pressed={targets.includes(d)}
                onClick={() =>
                  setTargets((x) =>
                    x.includes(d) ? x.filter((y) => y !== d) : [...x, d],
                  )
                }
              >
                {weekday(d).slice(0, 2)} {date(d).slice(0, 5)}
              </Chip>
            ))}
          </div>
          <p className="small muted">
            Wat er op die dagen al staat, blijft staan. Gegeten-vinkjes worden
            niet meegekopieerd.
          </p>
        </>
      )}
    </Sheet>
  );
}

function CopyWeekSheet({
  open,
  monday,
  onClose,
}: {
  open: boolean;
  monday: string;
  onClose: () => void;
}) {
  const { data, refresh } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const prev = addDays(monday, -7);
  const entries = data.plan.filter((e) => e.day >= prev && e.day < monday);
  const extras = data.extras.filter((x) => x.day >= prev && x.day < monday);
  const thisWeekHas = data.plan.some(
    (e) => e.day >= monday && e.day < addDays(monday, 7),
  );
  async function copy() {
    setBusy(true);
    try {
      await db.addPlanEntries(
        entries.map((e) => ({
          day: addDays(e.day, 7),
          moment: e.moment,
          meal_id: e.meal_id,
          portions: Number(e.portions),
          from_freezer: e.from_freezer,
        })),
      );
      for (const x of extras)
        await db.addExtra(
          addDays(x.day, 7),
          x.name,
          Number(x.kcal),
          Number(x.protein),
        );
      await refresh();
      toast("Vorige week gekopieerd");
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Vorige week kopiëren"
      footer={
        <button
          type="button"
          className="btn btn--primary btn--block"
          disabled={busy || (!entries.length && !extras.length)}
          onClick={copy}
        >
          Kopiëren naar deze week
        </button>
      }
    >
      <p>
        {entries.length} {entries.length === 1 ? "meal" : "meals"} en{" "}
        {extras.length} {extras.length === 1 ? "extra" : "extra's"} van de week
        van {date(prev)} komen op dezelfde dagen van deze week.
      </p>
      {thisWeekHas && (
        <Notice tone="warn">
          <p className="small">
            Deze week staat al iets gepland. Dat blijft staan; de kopie komt
            erbij.
          </p>
        </Notice>
      )}
    </Sheet>
  );
}
