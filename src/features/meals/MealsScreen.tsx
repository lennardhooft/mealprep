import { Screen } from '../../app/nav';
import { MealsEmpty } from '../screens';

export function MealsScreen() {
  return (
    <Screen title="Meals" main>
      <MealsEmpty />
    </Screen>
  );
}
