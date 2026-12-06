/*! custom-home-assistant-cards v1.0.0 | MIT */
/**
 * temperature-history-card
 *
 * Home Assistant Lovelace card that shows the values of a single entity at
 * several points in time (now, -24 h, -48 h, ...). Numbers only, no chart.
 * History is read directly from the Recorder through the frontend WebSocket
 * API (`history/history_during_period`); no backend component or helper
 * sensors are needed.
 *
 * The first half of this file is pure logic (no DOM, unit-tested); the second
 * half is the custom element.
 */

export const CARD_VERSION = '1.0.0';
export const CARD_TYPE = 'temperature-history-card';

const MINUS = '−'; // typographic minus sign
const NBSP = ' ';
const PLACEHOLDER = '—'; // em dash: "no value"
const INVALID_STATES = new Set(['unknown', 'unavailable', 'none']);

export const DEFAULTS = Object.freeze({
  count: 3,
  interval_hours: 24,
  display_mode: 'absolute',
  show_current: true,
  decimals: 1,
  tolerance_minutes: 30,
  refresh_interval: 300,
  show_unit: true,
});

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Validate a raw card config and return a normalized copy with defaults
 * applied and `hours_back` resolved. Throws ConfigError with a readable
 * message on invalid input.
 */
export function normalizeConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ConfigError('Konfigurace karty chybí nebo není objekt.');
  }
  const cfg = { ...DEFAULTS, ...stripUndefined(raw) };

  if (typeof cfg.entity !== 'string' || !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(cfg.entity)) {
    throw new ConfigError(
      cfg.entity === undefined
        ? 'Chybí povinná volba "entity".'
        : `Volba "entity" musí být ID entity (např. sensor.teplota), nikoli: ${JSON.stringify(cfg.entity)}.`,
    );
  }
  if (cfg.name !== undefined && typeof cfg.name !== 'string') {
    throw new ConfigError('Volba "name" musí být text.');
  }
  if (!Number.isInteger(cfg.count) || cfg.count <= 0) {
    throw new ConfigError('Volba "count" musí být kladné celé číslo.');
  }
  if (!isFiniteNumber(cfg.interval_hours) || cfg.interval_hours <= 0) {
    throw new ConfigError('Volba "interval_hours" musí být kladné číslo.');
  }
  if (cfg.hours_back !== undefined) {
    if (
      !Array.isArray(cfg.hours_back) ||
      cfg.hours_back.length === 0 ||
      !cfg.hours_back.every((h) => isFiniteNumber(h) && h >= 0)
    ) {
      throw new ConfigError('Volba "hours_back" musí být neprázdné pole nezáporných čísel.');
    }
  }
  if (cfg.display_mode !== 'absolute' && cfg.display_mode !== 'relative') {
    throw new ConfigError('Volba "display_mode" musí být "absolute" nebo "relative".');
  }
  if (!isFiniteNumber(cfg.tolerance_minutes) || cfg.tolerance_minutes <= 0) {
    throw new ConfigError('Volba "tolerance_minutes" musí být kladné číslo.');
  }
  if (!isFiniteNumber(cfg.refresh_interval) || cfg.refresh_interval <= 0) {
    throw new ConfigError('Volba "refresh_interval" musí být kladné číslo.');
  }
  if (!Number.isInteger(cfg.decimals) || cfg.decimals < 0 || cfg.decimals > 10) {
    throw new ConfigError('Volba "decimals" musí být celé číslo 0 až 10.');
  }
  for (const key of ['show_current', 'show_unit']) {
    if (typeof cfg[key] !== 'boolean') {
      throw new ConfigError(`Volba "${key}" musí být true nebo false.`);
    }
  }

  const hoursBack = resolveHoursBack(cfg);
  if (hoursBack.length === 0) {
    throw new ConfigError('Po aplikaci "show_current: false" nezůstal žádný časový bod k zobrazení.');
  }
  return { ...cfg, hours_back: hoursBack };
}

function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

/**
 * Compute the list of "hours back" time points, ascending and unique.
 * `hours_back` wins over `count` / `interval_hours`.
 * `show_current: false` drops the 0 point.
 */
export function resolveHoursBack(cfg) {
  const base = Array.isArray(cfg.hours_back)
    ? cfg.hours_back
    : Array.from({ length: cfg.count }, (_, i) => i * cfg.interval_hours);
  // Round to avoid float noise such as 3 * 0.1.
  const rounded = base.map((h) => Math.round(h * 1e6) / 1e6);
  const unique = [...new Set(rounded)].sort((a, b) => a - b);
  return cfg.show_current === false ? unique.filter((h) => h !== 0) : unique;
}

/* ------------------------------------------------------------------ */
/* Labels and number formatting                                        */
/* ------------------------------------------------------------------ */

function plainNumber(n) {
  return String(Math.round(n * 1e4) / 1e4);
}

/**
 * Label for a time point.
 *   0 -> "Nyní", 24 -> "−24 h", 48 -> "−48 h", 6 -> "−6 h",
 *   72 -> "−3 d", 96 -> "−4 d" (multiples of 24 h from 72 h up are shown in days).
 * 24 h and 48 h deliberately stay in hours: they are the default points.
 */
export function formatLabel(hours, lang = 'cs') {
  if (hours === 0) return lang.toLowerCase().startsWith('cs') ? 'Nyní' : 'Now';
  const days = hours / 24;
  if (hours >= 72 && Number.isInteger(days)) return `${MINUS}${days} d`;
  const text = plainNumber(hours).replace('.', lang.toLowerCase().startsWith('cs') ? ',' : '.');
  return `${MINUS}${text} h`;
}

/** Parse an entity state into a finite number, or null. */
export function parseNumeric(state) {
  if (typeof state === 'number') return Number.isFinite(state) ? state : null;
  if (typeof state !== 'string') return null;
  const trimmed = state.trim();
  if (trimmed === '' || !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function isValidState(state) {
  if (state === null || state === undefined) return false;
  const s = String(state).trim().toLowerCase();
  return s !== '' && !INVALID_STATES.has(s);
}

/** Map HA's `locale.number_format` setting to an Intl locale + options. */
function intlSettings(locale) {
  const lang = locale?.language || undefined;
  switch (locale?.number_format) {
    case 'comma_decimal':
      return { lang: 'en-US', useGrouping: true };
    case 'decimal_comma':
      return { lang: 'de', useGrouping: true };
    case 'space_comma':
      return { lang: 'fr', useGrouping: true };
    case 'none':
      return { lang, useGrouping: false };
    case 'system':
      return { lang: undefined, useGrouping: true };
    default:
      return { lang, useGrouping: true };
  }
}

/**
 * Format a number with fixed decimals using the HA locale.
 * `signed` prefixes "+" for positive values (relative mode). A value that
 * rounds to zero is shown without sign. Negative numbers use U+2212.
 */
export function formatNumber(value, decimals, locale, { signed = false } = {}) {
  const factor = 10 ** decimals;
  // Round half away from zero (symmetric for negatives); normalize -0 to 0.
  let rounded = (Math.sign(value) * Math.round(Math.abs(value) * factor)) / factor;
  if (rounded === 0) rounded = 0;
  const { lang, useGrouping } = intlSettings(locale);
  let text;
  try {
    text = new Intl.NumberFormat(lang, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping,
    }).format(Math.abs(rounded));
  } catch {
    text = Math.abs(rounded).toFixed(decimals);
  }
  if (rounded < 0) return `${MINUS}${text}`;
  if (signed && rounded > 0) return `+${text}`;
  return text;
}

/* ------------------------------------------------------------------ */
/* History handling                                                    */
/* ------------------------------------------------------------------ */

/**
 * Convert the raw `history/history_during_period` result for one entity into
 * `[{ t: epochMs, s: state }]` sorted by time. Understands both the compact
 * format (`s`, `lu`/`lc` in epoch seconds) and the full format
 * (`state`, `last_updated`/`last_changed` as ISO strings).
 * Timestamp priority: last_updated, then last_changed.
 */
export function parseHistory(rawEntries) {
  if (!Array.isArray(rawEntries)) return [];
  const out = [];
  for (const e of rawEntries) {
    if (!e || typeof e !== 'object') continue;
    const state = e.s !== undefined ? e.s : e.state;
    const t = toMillis(e.lu ?? e.last_updated ?? e.lc ?? e.last_changed);
    if (t === null || state === undefined) continue;
    out.push({ t, s: String(state) });
  }
  return out.sort((a, b) => a.t - b.t);
}

function toMillis(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value * 1000;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

/**
 * Pick the sample closest in time to `targetMs`, within `toleranceMs`
 * (inclusive). Samples with unknown / unavailable / none states are ignored.
 * On a tie the earlier sample wins. Nothing is interpolated or carried
 * forward: if no valid sample is in range, returns null.
 */
export function selectSample(samples, targetMs, toleranceMs) {
  let best = null;
  let bestDistance = Infinity;
  for (const sample of samples) {
    if (!isValidState(sample.s)) continue;
    const distance = Math.abs(sample.t - targetMs);
    if (distance > toleranceMs) continue;
    if (distance < bestDistance || (distance === bestDistance && sample.t < best.t)) {
      best = sample;
      bestDistance = distance;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* View model                                                          */
/* ------------------------------------------------------------------ */

/**
 * Build the columns to render.
 *
 * @param {object} p
 * @param {object} p.config      normalized config
 * @param {string|undefined} p.currentState  current entity state
 * @param {string} [p.unit]      unit_of_measurement
 * @param {Array|null} p.samples parsed history, or null while not loaded
 * @param {number} p.now         epoch ms
 * @param {object} [p.locale]    hass.locale
 * @returns {{columns: Array, error: string|null}}
 */
export function buildColumns({ config, currentState, unit, samples, now, locale }) {
  const lang = locale?.language || 'cs';
  const toleranceMs = config.tolerance_minutes * 60 * 1000;
  const relative = config.display_mode === 'relative';
  const currentNumber = parseNumeric(currentState);
  const currentValid = isValidState(currentState);

  if (relative && currentValid && currentNumber === null) {
    return {
      columns: [],
      error: `Relativní režim funguje jen s číselnými hodnotami, ale stav entity je "${currentState}". Použijte display_mode: absolute.`,
    };
  }

  const unitSuffix = config.show_unit && unit ? `${NBSP}${unit}` : '';

  const columns = config.hours_back.map((hours) => {
    const label = formatLabel(hours, lang);
    let raw; // undefined = loading, null = missing, string = state
    if (hours === 0) {
      raw = currentValid ? String(currentState) : null;
    } else if (samples === null) {
      raw = undefined;
    } else {
      const sample = selectSample(samples, now - hours * 3600 * 1000, toleranceMs);
      raw = sample ? sample.s : null;
    }

    if (raw === undefined) return { hours, label, text: '…', status: 'loading' };
    if (raw === null) return { hours, label, text: PLACEHOLDER, status: 'missing' };

    const number = parseNumeric(raw);
    if (number === null) {
      // Non-numeric state, absolute mode only (relative handled above).
      return { hours, label, text: raw, status: 'ok' };
    }
    if (relative) {
      if (currentNumber === null) return { hours, label, text: PLACEHOLDER, status: 'missing' };
      const diff = hours === 0 ? 0 : number - currentNumber;
      return {
        hours,
        label,
        text: formatNumber(diff, config.decimals, locale, { signed: true }) + unitSuffix,
        status: 'ok',
      };
    }
    return {
      hours,
      label,
      text: formatNumber(number, config.decimals, locale) + unitSuffix,
      status: 'ok',
    };
  });

  return { columns, error: null };
}

/* ------------------------------------------------------------------ */
/* Custom element                                                      */
/* ------------------------------------------------------------------ */

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STYLE = `
  :host { display: block; }
  ha-card { padding: 16px; }
  .title {
    font-size: var(--ha-card-header-font-size, 20px);
    font-weight: var(--ha-font-weight-normal, 400);
    color: var(--ha-card-header-color, var(--primary-text-color));
    margin-bottom: 12px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .row { display: flex; flex-wrap: wrap; gap: 12px 24px; }
  .col { flex: 1 1 5.5rem; min-width: 0; }
  .value {
    font-size: 1.5rem; line-height: 1.2;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .col.missing .value, .col.loading .value { color: var(--secondary-text-color); }
  .label { margin-top: 2px; font-size: 0.85rem; color: var(--secondary-text-color); }
  .note { margin-top: 12px; font-size: 0.8rem; color: var(--secondary-text-color); }
  .error { color: var(--error-color, #db4437); }
`;

const Base = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

export class TemperatureHistoryCard extends Base {
  constructor() {
    super();
    this._config = null;
    this._error = null;
    this._hass = null;
    this._samples = null; // null = not loaded yet
    this._historyError = false;
    this._lastAttempt = 0;
    this._samplesFetchedAt = null;
    this._loading = null; // in-flight promise
    this._generation = 0; // bumped on config change to drop stale results
    this._timer = null;
    this._lastStateObj = undefined;
    this._lastLocale = undefined;
    this._root = null;
  }

  /* ---- Lovelace API ---- */

  static getStubConfig(hass, entities = []) {
    const entity =
      entities.find((e) => e.startsWith('sensor.') && /temp/i.test(e)) ||
      entities.find((e) => e.startsWith('sensor.')) ||
      'sensor.temperature';
    return { entity };
  }

  setConfig(config) {
    this._generation += 1;
    this._samples = null;
    this._historyError = false;
    this._lastAttempt = 0;
    this._lastStateObj = undefined;
    try {
      this._config = normalizeConfig(config);
      this._error = null;
    } catch (err) {
      this._config = null;
      this._error = err instanceof Error ? err.message : String(err);
    }
    this._startTimer();
    this._render();
    this._maybeLoadHistory();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const stateObj = hass?.states?.[this._config.entity];
    if (stateObj !== this._lastStateObj || hass?.locale !== this._lastLocale) {
      this._lastStateObj = stateObj;
      this._lastLocale = hass?.locale;
      this._render(); // current value only; no history query
    }
    this._maybeLoadHistory();
  }

  get hass() {
    return this._hass;
  }

  getCardSize() {
    return 2;
  }

  getGridOptions() {
    return { columns: 6, rows: 2, min_columns: 3, min_rows: 2 };
  }

  /* ---- lifecycle ---- */

  connectedCallback() {
    this._startTimer();
    this._maybeLoadHistory();
  }

  disconnectedCallback() {
    this._stopTimer();
  }

  _startTimer() {
    this._stopTimer();
    if (!this._config || !this.isConnected) return;
    this._timer = setInterval(() => this._maybeLoadHistory(), this._config.refresh_interval * 1000);
  }

  _stopTimer() {
    if (this._timer !== null) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  /* ---- history ---- */

  _needsHistory() {
    return this._config && this._config.hours_back.some((h) => h > 0);
  }

  _maybeLoadHistory() {
    if (!this._needsHistory() || !this._hass?.callWS || !this.isConnected) return undefined;
    if (this._loading) return this._loading; // never run two identical queries
    const age = Date.now() - this._lastAttempt;
    if (this._lastAttempt !== 0 && age < this._config.refresh_interval * 1000 - 500) return undefined;
    return this._loadHistory();
  }

  _loadHistory() {
    const generation = this._generation;
    const { entity, hours_back: hoursBack, tolerance_minutes: tol } = this._config;
    const now = Date.now();
    const start = new Date(now - (Math.max(...hoursBack) * 3600 + tol * 60) * 1000);
    this._lastAttempt = now;

    this._loading = this._hass
      .callWS({
        type: 'history/history_during_period',
        start_time: start.toISOString(),
        end_time: new Date(now).toISOString(),
        entity_ids: [entity],
        include_start_time_state: false,
        significant_changes_only: false,
        minimal_response: true,
        no_attributes: true,
      })
      .then((result) => {
        if (generation !== this._generation) return; // config changed meanwhile
        this._samples = parseHistory(result?.[entity]);
        this._samplesFetchedAt = now;
        this._historyError = false;
      })
      .catch((err) => {
        if (generation !== this._generation) return;
        console.warn(`${CARD_TYPE}: failed to load history for ${entity}`, err);
        this._historyError = true;
        if (this._samples === null) this._samples = [];
        this._samplesFetchedAt = now;
      })
      .finally(() => {
        this._loading = null;
        if (generation === this._generation) this._render();
      });
    return this._loading;
  }

  /* ---- rendering ---- */

  _render() {
    if (!this._root) {
      this._root = this.attachShadow ? this.attachShadow({ mode: 'open' }) : null;
      if (!this._root) return;
    }
    if (this._error) {
      this._root.innerHTML = this._template('', `<div class="error">${escapeHtml(this._error)}</div>`);
      return;
    }

    const stateObj = this._hass?.states?.[this._config.entity];
    const title = this._config.name ?? stateObj?.attributes?.friendly_name ?? this._config.entity;

    if (this._hass && !stateObj) {
      this._root.innerHTML = this._template(
        title,
        `<div class="error">Entita ${escapeHtml(this._config.entity)} nebyla nalezena.</div>`,
      );
      return;
    }

    // History is anchored to the moment it was fetched so labels stay stable
    // between refreshes.
    const { columns, error } = buildColumns({
      config: this._config,
      currentState: stateObj?.state,
      unit: stateObj?.attributes?.unit_of_measurement,
      samples: this._needsHistory() ? this._samples : [],
      now: this._samplesFetchedAt ?? Date.now(),
      locale: this._hass?.locale,
    });

    if (error) {
      this._root.innerHTML = this._template(title, `<div class="error">${escapeHtml(error)}</div>`);
      return;
    }

    const cols = columns
      .map(
        (c) =>
          `<div class="col ${c.status}"><div class="value">${escapeHtml(c.text)}</div>` +
          `<div class="label">${escapeHtml(c.label)}</div></div>`,
      )
      .join('');
    const note = this._historyError
      ? '<div class="note">Historii se nepodařilo načíst, zobrazuji jen aktuální hodnotu.</div>'
      : '';
    this._root.innerHTML = this._template(title, `<div class="row">${cols}</div>${note}`);
  }

  _template(title, body) {
    return (
      `<style>${STYLE}</style><ha-card>` +
      (title ? `<div class="title">${escapeHtml(title)}</div>` : '') +
      `${body}</ha-card>`
    );
  }
}

if (typeof customElements !== 'undefined' && typeof window !== 'undefined') {
  if (!customElements.get(CARD_TYPE)) {
    customElements.define(CARD_TYPE, TemperatureHistoryCard);
  }
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === CARD_TYPE)) {
    window.customCards.push({
      type: CARD_TYPE,
      name: 'Temperature History Card',
      description: 'Shows the current value of an entity and its values 24 h, 48 h, ... ago. Numbers only, no chart.',
      preview: false,
      documentationURL: 'https://github.com/OWNER/custom-home-assistant-cards/tree/main/cards/temperature-history-card',
    });
  }
}
