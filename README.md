# Custom Home Assistant Cards

Kolekce znovupoužitelných vlastních Lovelace karet pro Home Assistant, instalovatelná přes [HACS](https://hacs.xyz).
Karty nemají žádné závislosti na jiných custom kartách ani na backendové komponentě.

## Karty

| Karta | Popis |
| --- | --- |
| [`temperature-history-card`](cards/temperature-history-card/README.md) | Hodnota entity nyní, před 24 h, před 48 h… jen čísla, bez grafu. |

## Instalace přes HACS

1. HACS → ⋮ (vpravo nahoře) → **Custom repositories**.
2. Repository: `https://github.com/OWNER/custom-home-assistant-cards`, Type: **Dashboard**. → **Add**.
3. Najděte „Custom Home Assistant Cards“ a klikněte na **Download**.
4. Obnovte prohlížeč (Ctrl+F5).

HACS obvykle zaregistruje Lovelace resource sám. Pokud ne (nebo používáte YAML mód dashboardů), přidejte ji ručně:
**Nastavení → Dashboardy → ⋮ → Zdroje → Přidat zdroj**

```yaml
url: /hacsfiles/custom-home-assistant-cards/custom-home-assistant-cards.js
type: module
```

V YAML módu:

```yaml
lovelace:
  resources:
    - url: /hacsfiles/custom-home-assistant-cards/custom-home-assistant-cards.js
      type: module
```

Jeden soubor `custom-home-assistant-cards.js` obsahuje všechny karty z repository; každá karta je navíc k dispozici samostatně v `dist/<karta>.js`.

## Struktura

```text
cards/<karta>/<karta>.js   zdroj karty (jeden soubor, čistá logika + custom element)
cards/<karta>/README.md    dokumentace karty
tests/                     testy (node:test)
scripts/                   kontrola syntaxe a build
dist/                      sestavené soubory instalované přes HACS (generované, `npm run build`)
```

## Přidání nové karty

1. Vytvořte `cards/<nazev>/<nazev>.js` (exportujte čistou logiku, custom element zaregistrujte přes `customElements.define`) a `cards/<nazev>/README.md`.
2. Přidejte testy do `tests/`.
3. `npm run build` – karta se automaticky objeví v bundlu. Přidejte ji do tabulky výše.

## Vývoj

```bash
npm ci
npm run validate   # kontrola syntaxe + ESLint + testy
npm run build      # vygeneruje dist/
```

CI (`.github/workflows/validate.yml`) při každém pushi spouští syntaxi, lint, testy a ověřuje, že `dist/` odpovídá zdrojům.

## Release

1. Zvyšte `version` v `package.json`, doplňte `CHANGELOG.md`.
2. `npm run build`, commit.
3. `git tag vX.Y.Z && git push --follow-tags` – workflow `release.yml` vytvoří GitHub release s `dist/*.js`. HACS nabízí verze podle releasů.

## Licence

MIT
