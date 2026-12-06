# temperature-history-card

Zobrazí hodnotu jedné entity v několika časových bodech – ve výchozím stavu **nyní, před 24 h a před 48 h**.
Pouze čísla, popisky a jednotka; žádný graf. Historii čte přímo z Recorderu přes WebSocket API Home Assistantu
(`history/history_during_period`). Nepotřebuje backendovou komponentu ani pomocné senzory.

```text
Obývák

Nyní       −24 h       −48 h
13,5 °C    14,1 °C     15,0 °C
```

## Použití

```yaml
type: custom:temperature-history-card
entity: sensor.livingroom_climate_temperature
name: Obývák
```

### Pět hodnot po 6 hodinách

```yaml
type: custom:temperature-history-card
entity: sensor.livingroom_climate_temperature
name: Obývák
count: 5
interval_hours: 6
```

Zobrazí: Nyní, −6 h, −12 h, −18 h, −24 h.

### Relativní režim

```yaml
type: custom:temperature-history-card
entity: sensor.livingroom_climate_temperature
name: Obývák
display_mode: relative
```

```text
Nyní       −24 h       −48 h
0,0 °C     +0,6 °C     +1,5 °C
```

Rozdíl = historická hodnota − aktuální hodnota (kladné číslo = dříve bylo tepleji). Aktuální hodnota je vždy `0`.

### Explicitní časové body

```yaml
type: custom:temperature-history-card
entity: sensor.outdoor_temperature
hours_back: [0, 1, 24, 168]
```

## Konfigurace

| Volba | Typ | Výchozí | Popis |
| --- | --- | --- | --- |
| `entity` | string | **povinné** | ID entity. |
| `name` | string | `friendly_name` entity | Název karty. |
| `count` | celé číslo > 0 | `3` | Počet časových bodů (včetně „Nyní“). |
| `interval_hours` | číslo > 0 | `24` | Rozestup bodů v hodinách. `count: 3` + `24` → 0, 24, 48. |
| `hours_back` | pole čísel ≥ 0 | – | Explicitní body v hodinách zpět. Má přednost před `count` a `interval_hours`. Řadí se vzestupně, duplicity se odstraní. |
| `display_mode` | `absolute` \| `relative` | `absolute` | Skutečné hodnoty / rozdíl proti aktuální hodnotě. |
| `show_current` | bool | `true` | Zobrazit bod `0` („Nyní“). `false` bod 0 odstraní i z `hours_back`. |
| `decimals` | celé číslo 0–10 | `1` | Počet desetinných míst. |
| `tolerance_minutes` | číslo > 0 | `30` | Maximální vzdálenost historického vzorku od požadovaného času. |
| `refresh_interval` | číslo > 0 (s) | `300` | Nejkratší odstup mezi dotazy na historii. |
| `show_unit` | bool | `true` | Zobrazit jednotku (`unit_of_measurement`) u hodnot. |

Neplatná konfigurace zobrazí v kartě srozumitelnou chybu.

### Popisky

`0` → `Nyní` (`Now` při jiném jazyce než češtině), `6` → `−6 h`, `24` → `−24 h`, `48` → `−48 h`.
Násobky 24 h od 72 h výše se zobrazí ve dnech (`72` → `−3 d`). 24 h a 48 h zůstávají v hodinách, protože jsou výchozí.

## Jak se vybírá historická hodnota

1. Pro bod `N` h zpět je cílový čas `teď − N h`. Pro `0` se použije **aktuální stav entity** (bez dotazu na historii).
2. Karta jedním dotazem `history/history_during_period` načte vzorky od `teď − max(N) − tolerance` do `teď`
   (`significant_changes_only: false`, `include_start_time_state: false`, `minimal_response`, `no_attributes`).
3. Každý vzorek se časuje podle **`last_updated`** (případně `last_changed`, pokud chybí).
4. Vybere se vzorek s nejmenší časovou vzdáleností k cílovému času; při shodě vyhrává dřívější.
5. Vzorek musí ležet v rozmezí `tolerance_minutes` (včetně). Stavy `unknown`, `unavailable` a `none` (a prázdné) se ignorují.
6. Pokud vhodný vzorek neexistuje, zobrazí se `—`. Hodnoty se **nikdy neinterpolují** ani se nepřenáší z dřívějška.

Důsledek: hodnota se bere z reálného záznamu blízko požadovaného času. Entita, která se několik hodin nezměnila
a nezapsala nový stav, nemá v okolí cíle vzorek, a proto zobrazí `—`; v takovém případě zvyšte `tolerance_minutes`.

## Aktualizace

- Změna `hass` jen překreslí aktuální hodnotu; historie se kvůli tomu znovu nenačítá.
- Historie se načítá nejvýše jednou za `refresh_interval`, při změně konfigurace/entity ihned.
- Souběžný dotaz se nespouští; výsledek zastaralého dotazu (po změně konfigurace) se zahodí.
- Časovač se při odpojení karty (`disconnectedCallback`) zruší.
- Selže-li dotaz, karta zobrazí aktuální hodnotu a poznámku; další pokus proběhne po `refresh_interval`.

## Omezení

- Funguje jen pro entity zaznamenávané Recorderem (nevyloučené z `recorder:`). Historie je dostupná jen po dobu `purge_keep_days`.
- Relativní režim vyžaduje číselný stav. U nenumerických entit zobrazí chybu; v `absolute` režimu se zobrazí surový stav.
- Hodnoty se lokalizují podle jazyka a formátu čísel uživatele v HA; popisky „Nyní“/„Now“ podle jazyka, ostatní texty chyb jsou česky.
- Vizuální editor není; konfigurace jen v YAML.
