// Types die exact overeenkomen met supabase/schema.sql (schema "mealprep").
// Pas dit bestand aan als je het schema wijzigt.

type Timestamps = { created_at: string; updated_at: string };

type Table<Row, Required extends keyof Row = never> = {
  Row: Row & Timestamps;
  Insert: Partial<Row & Timestamps> & Pick<Row, Required>;
  Update: Partial<Row & Timestamps>;
  Relationships: [];
};

export type MealKind = 'ontbijt' | 'lunch' | 'avondeten' | 'snack';
export type Moment = 'ontbijt' | 'lunch' | 'avondeten' | 'snack';
export type Theme = 'system' | 'light' | 'dark';
export type OptionList = 'type' | 'protein' | 'department';

export type SettingsRow = {
  user_id: string;
  day_max_kcal: number | null;
  day_min_protein: number | null;
  theme: Theme;
  onboarded: boolean;
};

export type PortionGoalRow = {
  user_id: string;
  kind: MealKind;
  max_kcal: number | null;
  min_protein: number | null;
};

export type OptionRow = {
  id: string;
  user_id: string;
  list: OptionList;
  value: string;
  position: number;
};

export type IngredientRow = {
  id: string;
  user_id: string;
  name: string;
  department: string | null;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  grams_per_piece: number | null;
  note: string | null;
  /** Altijd in huis: komt nooit op de boodschappenlijst. Leeg telt als nee. */
  always_in_house?: boolean | null;
};

export type MealRow = {
  id: string;
  user_id: string;
  name: string;
  type: string | null;
  protein_source: string | null;
  flavor: string | null;
  kind: MealKind;
  portions_per_batch: number;
  shelf_life_months: number | null;
  score: number | null;
  favorite: boolean;
  notes: string | null;
  archived: boolean;
};

export type MealIngredientRow = {
  id: string;
  user_id: string;
  meal_id: string;
  ingredient_id: string;
  amount_g: number;
  basis: 'batch' | 'portion';
  measure: string | null;
  position: number;
};

export type MealStepRow = {
  id: string;
  user_id: string;
  meal_id: string;
  position: number;
  text: string;
  timer_minutes: number | null;
};

export type FreezerBatchRow = {
  id: string;
  user_id: string;
  meal_id: string;
  frozen_on: string;
  count: number;
  eaten: number;
  discarded: number;
  note: string | null;
};

export type PlanEntryRow = {
  id: string;
  user_id: string;
  day: string;
  moment: Moment;
  meal_id: string;
  portions: number;
  from_freezer: boolean;
  eaten: boolean;
  position: number;
};

export type PlanExtraRow = {
  id: string;
  user_id: string;
  day: string;
  name: string;
  kcal: number;
  protein: number;
};

export type EatenLogRow = {
  id: string;
  user_id: string;
  eaten_on: string;
  meal_id: string;
  portions: number;
  freezer_batch_id: string | null;
  plan_entry_id: string | null;
  kcal: number;
  protein: number;
  client_op_id: string;
};

export type ShoppingListRow = {
  id: string;
  user_id: string;
  name: string;
  source: 'week' | 'custom';
  period_start: string | null;
  period_end: string | null;
  status: 'open' | 'done';
  plan_hash: string | null;
};

export type ShoppingListMealRow = {
  id: string;
  user_id: string;
  list_id: string;
  meal_id: string;
  portions: number;
};

export type ShoppingItemRow = {
  id: string;
  user_id: string;
  list_id: string;
  ingredient_id: string | null;
  name: string;
  amount_g: number | null;
  department: string | null;
  in_house: boolean;
  checked: boolean;
  manual: boolean;
  position: number;
};

export type Database = {
  mealprep: {
    Tables: {
      settings: Table<SettingsRow>;
      portion_goals: Table<PortionGoalRow, 'kind'>;
      options: Table<OptionRow, 'list' | 'value'>;
      ingredients: Table<IngredientRow, 'name'>;
      meals: Table<MealRow, 'name' | 'portions_per_batch'>;
      meal_ingredients: Table<MealIngredientRow, 'meal_id' | 'ingredient_id' | 'amount_g'>;
      meal_steps: Table<MealStepRow, 'meal_id' | 'text'>;
      freezer_batches: Table<FreezerBatchRow, 'meal_id' | 'frozen_on' | 'count'>;
      plan_entries: Table<PlanEntryRow, 'day' | 'moment' | 'meal_id'>;
      plan_extras: Table<PlanExtraRow, 'day' | 'name'>;
      eaten_log: Table<EatenLogRow, 'eaten_on' | 'meal_id' | 'client_op_id'>;
      shopping_lists: Table<ShoppingListRow, 'name' | 'source'>;
      shopping_list_meals: Table<ShoppingListMealRow, 'list_id' | 'meal_id' | 'portions'>;
      shopping_items: Table<ShoppingItemRow, 'list_id' | 'name'>;
    };
    Views: Record<string, never>;
    Functions: {
      ensure_defaults: { Args: Record<string, never>; Returns: undefined };
      save_meal: {
        Args: { p_meal: Record<string, unknown>; p_ingredients: Record<string, unknown>[]; p_steps: Record<string, unknown>[] };
        Returns: string;
      };
      mark_eaten: {
        Args: {
          p_op_id: string;
          p_meal_id: string;
          p_on: string;
          p_portions: number;
          p_kcal: number;
          p_protein: number;
          p_from_freezer: boolean;
          p_plan_entry_id?: string | null;
        };
        Returns: EatenLogRow & Timestamps;
      };
      undo_eaten: { Args: { p_log_id: string }; Returns: boolean };
      restore_backup: { Args: { p: Record<string, unknown> }; Returns: Record<string, number> };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
