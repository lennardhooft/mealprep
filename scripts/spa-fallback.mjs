// GitHub Pages kent geen app-routes: /mealprep/vandaag bestaat daar niet als bestand.
// - Elke vaste route krijgt een eigen kopie van index.html, zodat die met status 200 opent
//   (belangrijk voor de app op het beginscherm, die op /mealprep/vandaag start).
// - 404.html krijgt dezelfde inhoud voor de overige links (bv. /mealprep/meals/123).
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const routes = ['vandaag', 'meals', 'meals/nieuw', 'meals/vergelijk', 'ingredienten', 'week', 'boodschappen', 'vriezer', 'instellingen', 'inzichten'];
for (const r of routes) {
  // vandaag.html: GitHub Pages serveert /mealprep/vandaag dan rechtstreeks, zonder doorverwijzing.
  mkdirSync(dirname(`dist/${r}.html`), { recursive: true });
  copyFileSync('dist/index.html', `dist/${r}.html`);
}
copyFileSync('dist/index.html', 'dist/404.html');
console.log(`index.html gekopieerd naar ${routes.length} routes en 404.html`);
