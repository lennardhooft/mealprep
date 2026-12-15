// GitHub Pages kent geen app-routes: een pagina als /mealprep/meals/123 vernieuwen zou een 404 geven.
// Daarom krijgt 404.html dezelfde inhoud als index.html, zodat de app altijd opstart en zelf de route toont.
import { copyFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/404.html');
console.log('404.html aangemaakt voor directe links');
