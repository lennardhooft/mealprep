# Mealprep

Een app voor je gsm om je meals te bewaren, te koken, te plannen, boodschappen te doen en bij te houden wat er in je vriezer ligt. Je zet hem op je beginscherm en hij werkt ook als de verbinding even wegvalt.

- **Online:** https://lennardhooft.github.io/mealprep/
- **Gegevens:** Supabase (database en login). Alleen jij kunt inloggen; er is geen registratiescherm.
- **Hosting:** GitHub Pages. Elke wijziging op `main` komt vanzelf online.

> **Belangrijk:** alle bestanden van de app (de code, niet je gegevens) zijn online leesbaar voor wie de link kent. Zet er daarom nooit iets geheims of persoonlijks in. De Supabase-URL en de *publishable key* mogen wel in de browser staan: daar zijn ze voor bedoeld. Een *secret key* of *service_role-key* hoort nooit in deze app.

---

## Inhoud

1. [Supabase-project aanmaken en schema.sql uitvoeren](#1-supabase-project-aanmaken-en-schemasql-uitvoeren)
2. [Data API: schema mealprep toevoegen](#2-data-api-schema-mealprep-toevoegen)
3. [Je gebruiker aanmaken en registraties uitzetten](#3-je-gebruiker-aanmaken-en-registraties-uitzetten)
4. [De URL en publishable key vinden en invullen](#4-de-url-en-publishable-key-vinden-en-invullen)
5. [De app online zetten (GitHub Pages)](#5-de-app-online-zetten-github-pages)
6. [Inloggen, doelen instellen en je eerste meal](#6-inloggen-doelen-instellen-en-je-eerste-meal)
7. [De app op je beginscherm zetten](#7-de-app-op-je-beginscherm-zetten)
8. [Een back-up maken en terugzetten](#8-een-back-up-maken-en-terugzetten)
9. [Een nieuwe versie online zetten](#9-een-nieuwe-versie-online-zetten)
10. [Goed om te weten](#10-goed-om-te-weten)
11. [Voor wie aan de code werkt](#11-voor-wie-aan-de-code-werkt)

---

## 1. Supabase-project aanmaken en schema.sql uitvoeren

Heb je al een Supabase-project (zoals dat van Gainly)? Dan kun je dat gebruiken: Mealprep zit in een eigen schema `mealprep` en raakt de andere tabellen niet aan. Ga dan meteen naar stap 4 hieronder.

1. Ga naar https://supabase.com en log in (of maak een gratis account).
2. Klik op **New project**.
3. Kies je organisatie, geef het project een naam (bv. `mealprep`), kies een sterk databasewachtwoord (bewaar het in je wachtwoordmanager) en kies als regio **West EU (Paris)** of **Central EU (Frankfurt)**.
4. Klik op **Create new project** en wacht tot het project klaar is (een paar minuten).
5. Klik links op **SQL Editor** en daarna op **New query**.
6. Open in deze map het bestand `supabase/schema.sql`, kopieer **alles** en plak het in de editor.
7. Klik op **Run**. Vraagt Supabase of je zeker bent ("destructive operations"), klik dan nog eens op **Run**.
8. Onderaan verschijnt **Success**. Klaar.

Het script kun je altijd opnieuw uitvoeren, bijvoorbeeld na een nieuwe versie van de app: het maakt alleen aan wat ontbreekt en wist geen gegevens.

## 2. Data API: schema mealprep toevoegen

Supabase geeft een nieuw schema niet vanzelf vrij. Zonder deze stap zegt de app "Supabase geeft de tabellen van de app nog niet vrij".

1. Klik in je project links op **Integrations** (of **Project Settings**) en kies **Data API**.
2. Open het tabblad **Settings**.
3. Zoek **Exposed schemas**. Klik in het veld en vink **mealprep** aan (laat `public` gewoon staan).
4. Klik op **Save**.

De tabellen blijven beschermd: elke tabel heeft Row Level Security, en alleen een ingelogde gebruiker ziet zijn eigen rijen. Wie niet ingelogd is, krijgt niets te zien.

## 3. Je gebruiker aanmaken en registraties uitzetten

### Je gebruiker aanmaken

1. Klik links op **Authentication** en daarna op **Users**.
2. Klik rechtsboven op **Add user** › **Create new user**.
3. Vul je e-mailadres en een sterk wachtwoord in.
4. Vink **Auto Confirm User** aan (anders moet je eerst een bevestigingsmail openen).
5. Klik op **Create user**.

Gebruik je het project van Gainly? Dan bestaat je gebruiker al: log in met hetzelfde e-mailadres en wachtwoord.

### Registraties uitzetten

Zo kan niemand anders een account maken, ook niet via de achterdeur.

1. Klik links op **Authentication** en daarna op **Sign In / Providers** (soms **Providers** of **Settings**).
2. Zet **Allow new users to sign up** uit.
3. Klik op **Save changes**.

## 4. De URL en publishable key vinden en invullen

1. Klik bovenaan in je project op **Connect** (of ga naar **Project Settings** › **API Keys**).
2. Kopieer de **Project URL**. Die ziet eruit als `https://abcdefgh.supabase.co`.
3. Kopieer de **Publishable key**. Die begint met `sb_publishable_`.
   - Neem **niet** de *secret key* (`sb_secret_…`) of de *service_role*-key. De app weigert die trouwens te gebruiken.

Waar je ze invult:

- **Voor de online app:** in GitHub, zie stap 5.4 hieronder.
- **Om de app op je computer te draaien:** kopieer `.env.example` naar een nieuw bestand `.env` en vul beide waarden in. Het bestand `.env` gaat nooit mee naar GitHub.

## 5. De app online zetten (GitHub Pages)

Eenmalig:

1. Maak op https://github.com/new een repository met de naam **mealprep**. Kies **Public** (GitHub Pages is gratis voor publieke repositories) en voeg geen README toe.
2. Zet de bestanden van deze map erin (zie stap 9 voor hoe je dat doet met GitHub Desktop of de terminal).
3. Ga in de repository naar **Settings** › **Pages**. Kies bij **Source** de optie **GitHub Actions**.
4. Ga naar **Settings** › **Secrets and variables** › **Actions** en open het tabblad **Variables**. Klik twee keer op **New repository variable**:
   - Naam `VITE_SUPABASE_URL`, waarde: je Project URL.
   - Naam `VITE_SUPABASE_PUBLISHABLE_KEY`, waarde: je publishable key.
5. Ga naar het tabblad **Actions**, kies **Online zetten** en klik op **Run workflow**.
6. Na een paar minuten staat er een groen vinkje. Je app staat dan op `https://<jouw-github-naam>.github.io/mealprep/`.

Heet je repository anders dan `mealprep`? Pas dan in `vite.config.ts` de regel `base: '/mealprep/'` en in hetzelfde bestand `start_url`, `scope` en `navigateFallback` aan naar de nieuwe naam.

## 6. Inloggen, doelen instellen en je eerste meal

1. Open de app en log in met je e-mailadres en wachtwoord. Je blijft ingelogd op dat toestel.
2. Bij de eerste start vraagt de app je doelen: een **dagdoel** (max. kcal, min. eiwit) en een doel per soort maaltijd (ontbijt, lunch, avondeten, snack). Je mag velden leeg laten en alles later aanpassen in **Instellingen** (tandwiel rechtsboven).
3. Tik op **Je eerste meal toevoegen**. Geef hem een naam en het aantal porties per batch.
4. Voeg ingrediënten toe. Typ een naam: bestaat het ingrediënt nog niet, tik dan op **Nieuw: … aanmaken** en vul de voedingswaarden per 100 g in (staan op het etiket).
5. Kies per ingrediënt **Hele batch** (wordt verdeeld over de porties) of **Per portie** (zoals één wrap per portie).
6. Rechts of onderaan zie je meteen kcal en eiwit per portie en of je je doel haalt. Tik op **Meal bewaren**.

## 7. De app op je beginscherm zetten

**iPhone (Safari):**

1. Open de app-link in **Safari** (niet in Chrome of een andere app).
2. Tik onderaan op het deelicoon (vierkant met pijl omhoog).
3. Scrol en tik op **Zet op beginscherm**.
4. Tik op **Voeg toe**. De app opent voortaan schermvullend, zonder adresbalk.

**Android (Chrome):**

1. Open de app-link in **Chrome**.
2. Tik rechtsboven op de drie puntjes.
3. Tik op **App installeren** (of **Toevoegen aan startscherm**).
4. Bevestig met **Installeren**.

Log na het toevoegen één keer in vanuit het nieuwe icoon: op iPhone heeft de app op het beginscherm een eigen login, los van Safari.

## 8. Een back-up maken en terugzetten

**Back-up maken:**

1. Open **Instellingen** (tandwiel) en scrol naar **Back-up**.
2. Tik op **Exporteren naar JSON**. Er wordt een bestand `mealprep-back-up-JJJJ-MM-DD.json` gedownload. Bewaar het op een veilige plek (bv. iCloud Drive of Google Drive).
3. Wil je alles in een spreadsheet bekijken? Tik op **Exporteren naar Excel**. Dat bestand is om te lezen; terugzetten gaat met het JSON-bestand.

**Back-up terugzetten:**

1. Open **Instellingen** › **Back-up** en tik op **Back-up terugzetten**.
2. Kies het JSON-bestand.
3. Je ziet eerst een voorbeeld: hoeveel meals, ingrediënten, vriezerbatches … je nu hebt en hoeveel er in de back-up zitten.
4. Tik op **Ja, vervang mijn gegevens** als het klopt. De app downloadt eerst automatisch een back-up van wat je nu hebt, zodat je altijd terug kunt.
5. Het terugzetten gebeurt in één keer: lukt het niet, dan verandert er niets.

Terugzetten heeft de databasefunctie `restore_backup` nodig. Die zit in `supabase/schema.sql`; heb je dat script uitgevoerd vóór deze functie bestond, voer het dan nog eens uit (stap 1, punten 5–8).

## 9. Een nieuwe versie online zetten

Elke keer dat er een wijziging op de branch `main` van GitHub komt, zet GitHub Actions de app vanzelf online (2 à 3 minuten). Je ziet de voortgang in het tabblad **Actions**.

- **Met GitHub Desktop:** open de repository, kijk de wijzigingen na, typ een korte beschrijving, klik op **Commit to main** en daarna op **Push origin**.
- **Met de terminal**, in deze map:

  ```bash
  git add -A
  git commit -m "Korte beschrijving van de wijziging"
  git push
  ```

Op je gsm verschijnt daarna **Nieuwe versie klaar**. Tik op **Vernieuwen** wanneer het jou past; de app herlaadt nooit vanzelf terwijl je iets invult.

Werd er iets aan de database veranderd (een nieuw bestand of nieuwe regels in `supabase/schema.sql`)? Voer het script dan opnieuw uit in de SQL Editor (stap 1). Dat is veilig: je gegevens blijven staan.

## 10. Goed om te weten

- **Gratis Supabase-project kan pauzeren.** Na ongeveer een week met weinig activiteit zet Supabase een gratis project op pauze. De app zegt dan dat Supabase niet bereikbaar is. Open het Supabase-dashboard, kies je project en klik op **Restore project**. Na een paar minuten werkt alles weer; je gegevens blijven bewaard.
- **Offline.** Zonder verbinding toont de app de laatst bekende gegevens met het label "Offline, bijgewerkt om …". Afvinken op je boodschappenlijst en **Opgegeten** werken ook offline: ze wachten in een wachtrij en worden één keer verstuurd zodra je weer verbinding hebt. Meals bewerken, plannen en back-ups kunnen alleen online; wat je in het formulier typt, blijft bewaard.
- **Uitloggen** wist de kopie van je gegevens op dat toestel.
- **Alles is openbaar leesbaar.** De code van de app staat in een publieke repository en de app-bestanden staan online. Je gegevens zelf staan in Supabase en zijn alleen zichtbaar na inloggen, maar zet nooit wachtwoorden, sleutels of persoonlijke gegevens in de code, de README of de testbestanden.
- **Testgegevens.** De map `tests/` bevat controlewaarden om te bewijzen dat de berekeningen kloppen. Die komen nooit in de app of in de database.

## 11. Voor wie aan de code werkt

Nodig: Node.js 22.

```bash
npm install
npm run dev
```

De app draait dan op http://localhost:5181/mealprep/ (met je eigen `.env`).

| Opdracht | Wat het doet |
| --- | --- |
| `npm run dev` | De app lokaal draaien, met automatisch herladen |
| `npm test` | Alle tests (berekeningen, Excel-export) |
| `npm run typecheck` | TypeScript nakijken |
| `npm run build` | De online versie bouwen in `dist/` |

Mappen:

```
src/
  app/            opstart, routes, navigatie, gedeelde gegevens (Store), offline-label
  features/       één map per onderdeel: vandaag, meals, week, boodschappen,
                  vriezer, ingredienten, inzichten, instellingen, backup
  components/     knoppen, velden, sheets en andere bouwstenen
  lib/            calc.ts (alle berekeningen), db.ts (Supabase), offline.ts (kopie en wachtrij)
  styles/         kleuren, letters en afstanden als variabelen (tokens.css)
public/           iconen
supabase/         databaseschema (schema.sql) en een beveiligingstest
tests/            tests met de controlewaarden
```

Afspraken:

- Alle berekeningen staan in `src/lib/calc.ts`. Berekende macro's worden nooit in de database bewaard.
- Kleuren alleen via de variabelen in `src/styles/tokens.css`.
- Tekst die je zelf typt, wordt altijd als gewone tekst getoond, nooit als HTML.
- Bibliotheken: React, React Router, supabase-js, lucide-react (iconen), Inter (lettertype) en vite-plugin-pwa. Versies liggen vast in `package.json`.
