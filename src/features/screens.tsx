// Fase 1: de vijf hoofdschermen met hun lege toestand. In de volgende fases vullen ze zich.
import { Link } from 'react-router-dom';
import { CalendarDays, Plus, ShoppingBasket, Snowflake, Sun, Utensils } from 'lucide-react';
import { Screen } from '../app/nav';
import { EmptyState } from '../components/ui';
import { longDate } from '../lib/format';
import { todayISO } from '../lib/calc';

export function VandaagScreen() {
  const today = todayISO();
  return (
    <Screen title="Vandaag" main>
      <p className="muted" style={{ textTransform: 'capitalize' }}>
        {longDate(today)}
      </p>
      <EmptyState
        icon={<Sun size={26} />}
        title="Nog niets gepland vandaag"
        text="Hier zie je wat je vandaag eet. Voeg eerst een meal toe, daarna plan je hem in Week."
      >
        <Link to="/meals/nieuw" className="btn btn--primary">
          <Plus size={18} aria-hidden="true" />
          Meal toevoegen
        </Link>
      </EmptyState>
    </Screen>
  );
}

export function WeekScreen() {
  return (
    <Screen title="Week" main>
      <EmptyState icon={<CalendarDays size={26} />} title="Je week is nog leeg" text="Hier plan je per dag je meals. Voeg eerst een meal toe om hem te kunnen plannen.">
        <Link to="/meals/nieuw" className="btn btn--primary">
          <Plus size={18} aria-hidden="true" />
          Meal toevoegen
        </Link>
      </EmptyState>
    </Screen>
  );
}

export function BoodschappenScreen() {
  return (
    <Screen title="Boodschappen" main>
      <EmptyState
        icon={<ShoppingBasket size={26} />}
        title="Nog geen boodschappenlijst"
        text="Hier komt je lijst, opgeteld per afdeling. Je maakt hem vanuit je week of vanuit meals die je kiest, dus voeg eerst een meal toe."
      >
        <Link to="/meals/nieuw" className="btn btn--primary">
          <Plus size={18} aria-hidden="true" />
          Meal toevoegen
        </Link>
      </EmptyState>
    </Screen>
  );
}

export function VriezerScreen() {
  return (
    <Screen title="Vriezer" main>
      <EmptyState
        icon={<Snowflake size={26} />}
        title="Je vriezer is leeg"
        text="Hier zie je hoeveel porties er liggen en wat eerst op moet. Na het koken van een meal vries je hier porties in."
      >
        <Link to="/meals/nieuw" className="btn btn--primary">
          <Plus size={18} aria-hidden="true" />
          Meal toevoegen
        </Link>
      </EmptyState>
    </Screen>
  );
}

export function MealsEmpty() {
  return (
    <EmptyState icon={<Utensils size={26} />} title="Nog geen meals" text="Hier staan al je meals met kcal en eiwit per portie. Voeg je eerste meal toe met zijn ingrediënten en stappen.">
      <Link to="/meals/nieuw" className="btn btn--primary">
        <Plus size={18} aria-hidden="true" />
        Meal toevoegen
      </Link>
    </EmptyState>
  );
}
