import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeConfig,
  resolveHoursBack,
  formatLabel,
  formatNumber,
  parseNumeric,
  parseHistory,
  selectSample,
  buildColumns,
  TemperatureHistoryCard,
} from '../cards/temperature-history-card/temperature-history-card.js';

const H = 3600 * 1000;
const MIN = 60 * 1000;
const NOW = Date.UTC(2026, 0, 10, 12, 0, 0);
const cs = { language: 'cs' };

const cfg = (extra = {}) => normalizeConfig({ entity: 'sensor.temp', ...extra });

/* ---------- time points ---------- */

test('default time points are now, 24 h, 48 h', () => {
  assert.deepEqual(cfg().hours_back, [0, 24, 48]);
});

test('count and interval_hours generate time points', () => {
  assert.deepEqual(cfg({ count: 5, interval_hours: 6 }).hours_back, [0, 6, 12, 18, 24]);
  assert.deepEqual(cfg({ count: 4, interval_hours: 0.5 }).hours_back, [0, 0.5, 1, 1.5]);
});

test('hours_back takes precedence and is sorted and de-duplicated', () => {
  assert.deepEqual(cfg({ hours_back: [48, 0, 24, 24], count: 9 }).hours_back, [0, 24, 48]);
});

test('show_current: false drops the zero point', () => {
  assert.deepEqual(cfg({ show_current: false }).hours_back, [24, 48]);
  assert.deepEqual(resolveHoursBack({ hours_back: [0, 6], show_current: false }), [6]);
  assert.throws(() => cfg({ hours_back: [0], show_current: false }), /žádný časový bod/);
});

test('labels', () => {
  assert.equal(formatLabel(0), 'Nyní');
  assert.equal(formatLabel(0, 'en'), 'Now');
  assert.equal(formatLabel(24), '\u221224 h');
  assert.equal(formatLabel(48), '\u221248 h');
  assert.equal(formatLabel(6), '\u22126 h');
  assert.equal(formatLabel(72), '\u22123 d');
  assert.equal(formatLabel(1.5), '\u22121,5 h');
  assert.equal(formatLabel(1.5, 'en'), '\u22121.5 h');
});

/* ---------- sample selection ---------- */

const s = (hoursAgo, state) => ({ t: NOW - hoursAgo * H, s: String(state) });

test('selectSample picks the nearest sample', () => {
  const samples = [s(25, 10), s(24.1, 11), s(23.5, 12)];
  assert.equal(selectSample(samples, NOW - 24 * H, 60 * MIN).s, '11');
});

test('selectSample tie prefers the earlier sample', () => {
  const samples = [s(24.25, 1), s(23.75, 2)];
  assert.equal(selectSample(samples, NOW - 24 * H, 60 * MIN).s, '1');
});

test('tolerance is inclusive and enforced', () => {
  const samples = [s(24.5, 7)];
  assert.equal(selectSample(samples, NOW - 24 * H, 30 * MIN).s, '7');
  assert.equal(selectSample(samples, NOW - 24 * H, 29 * MIN), null);
});

test('no samples -> null, nothing is interpolated', () => {
  assert.equal(selectSample([], NOW, 30 * MIN), null);
  assert.equal(selectSample([s(30, 1), s(18, 3)], NOW - 24 * H, 30 * MIN), null);
});

test('unknown, unavailable, none and empty states are ignored', () => {
  const samples = [s(24, 'unknown'), s(24.1, 'unavailable'), s(24.2, 'None'), s(24.3, ''), s(24.4, 9.5)];
  assert.equal(selectSample(samples, NOW - 24 * H, 60 * MIN).s, '9.5');
  assert.equal(selectSample(samples.slice(0, 4), NOW - 24 * H, 60 * MIN), null);
});

test('parseHistory understands compact and full formats and sorts', () => {
  const out = parseHistory([
    { s: '2', lu: 200 },
    { state: '1', last_updated: '1970-01-01T00:01:40Z' },
    { s: '3', lc: 300 },
    { s: '4' }, // no timestamp: dropped
    null,
  ]);
  assert.deepEqual(out, [
    { t: 100000, s: '1' },
    { t: 200000, s: '2' },
    { t: 300000, s: '3' },
  ]);
  assert.deepEqual(parseHistory(undefined), []);
});

/* ---------- formatting ---------- */

test('formatNumber uses decimals and locale', () => {
  assert.equal(formatNumber(13.5, 1, cs), '13,5');
  assert.equal(formatNumber(13.5, 1, { language: 'en' }), '13.5');
  assert.equal(formatNumber(13.456, 2, cs), '13,46');
  assert.equal(formatNumber(14, 0, cs), '14');
  assert.equal(formatNumber(-2.5, 1, cs), '\u22122,5');
});

test('formatNumber signed mode and zero handling', () => {
  assert.equal(formatNumber(0.6, 1, cs, { signed: true }), '+0,6');
  assert.equal(formatNumber(-0.6, 1, cs, { signed: true }), '\u22120,6');
  assert.equal(formatNumber(0, 1, cs, { signed: true }), '0,0');
  assert.equal(formatNumber(-0.04, 1, cs, { signed: true }), '0,0');
});

test('parseNumeric', () => {
  assert.equal(parseNumeric('13.5'), 13.5);
  assert.equal(parseNumeric('-2'), -2);
  assert.equal(parseNumeric('on'), null);
  assert.equal(parseNumeric(''), null);
  assert.equal(parseNumeric('unknown'), null);
});

/* ---------- absolute / relative ---------- */

const samples = [s(24, 14.1), s(48, 15.0)];
const base = { currentState: '13.5', unit: '°C', samples, now: NOW, locale: cs };
const texts = (r) => r.columns.map((c) => `${c.label}|${c.text}`);

test('absolute mode', () => {
  const r = buildColumns({ ...base, config: cfg() });
  assert.equal(r.error, null);
  assert.deepEqual(texts(r), ['Nyní|13,5\u00a0°C', '\u221224 h|14,1\u00a0°C', '\u221248 h|15,0\u00a0°C']);
});

test('relative mode: current is always 0, others are value minus current', () => {
  const r = buildColumns({ ...base, config: cfg({ display_mode: 'relative' }) });
  assert.deepEqual(texts(r), ['Nyní|0,0\u00a0°C', '\u221224 h|+0,6\u00a0°C', '\u221248 h|+1,5\u00a0°C']);
});

test('relative mode shows negative differences with a minus', () => {
  const r = buildColumns({
    ...base,
    currentState: '16',
    config: cfg({ display_mode: 'relative' }),
  });
  assert.equal(r.columns[1].text, '\u22121,9\u00a0°C');
});

test('relative mode with non-numeric state gives an error', () => {
  const r = buildColumns({ ...base, currentState: 'heat', config: cfg({ display_mode: 'relative' }) });
  assert.match(r.error, /číselnými hodnotami/);
});

test('absolute mode with non-numeric state shows the raw state', () => {
  const r = buildColumns({
    ...base,
    currentState: 'heat',
    samples: [s(24, 'cool'), s(48, 'heat')],
    config: cfg(),
  });
  assert.deepEqual(texts(r), ['Nyní|heat', '\u221224 h|cool', '\u221248 h|heat']);
});

test('missing history shows an em dash; not loaded shows an ellipsis', () => {
  const missing = buildColumns({ ...base, samples: [], config: cfg() });
  assert.deepEqual(texts(missing).slice(1), ['\u221224 h|\u2014', '\u221248 h|\u2014']);
  const loading = buildColumns({ ...base, samples: null, config: cfg() });
  assert.equal(loading.columns[0].text, '13,5\u00a0°C');
  assert.equal(loading.columns[1].status, 'loading');
});

test('unavailable current state shows an em dash and does not break relative mode', () => {
  const r = buildColumns({ ...base, currentState: 'unavailable', config: cfg({ display_mode: 'relative' }) });
  assert.equal(r.error, null);
  assert.deepEqual(r.columns.map((c) => c.text), ['\u2014', '\u2014', '\u2014']);
});

test('tolerance applies per config', () => {
  const near = [s(24.4, 14.1)];
  const tight = buildColumns({ ...base, samples: near, config: cfg({ tolerance_minutes: 10 }) });
  assert.equal(tight.columns[1].text, '\u2014');
  const loose = buildColumns({ ...base, samples: near, config: cfg({ tolerance_minutes: 30 }) });
  assert.equal(loose.columns[1].text, '14,1\u00a0°C');
});

test('show_unit: false and decimals', () => {
  const r = buildColumns({ ...base, config: cfg({ show_unit: false, decimals: 0 }) });
  assert.deepEqual(texts(r), ['Nyní|14', '\u221224 h|14', '\u221248 h|15']);
});

test('show_current: false removes the first column', () => {
  const r = buildColumns({ ...base, config: cfg({ show_current: false }) });
  assert.deepEqual(r.columns.map((c) => c.hours), [24, 48]);
});

test('other units: %, W, kWh', () => {
  for (const unit of ['%', 'W', 'kWh']) {
    const r = buildColumns({ ...base, unit, config: cfg() });
    assert.equal(r.columns[0].text, `13,5\u00a0${unit}`);
  }
});

/* ---------- config validation ---------- */

test('entity is required and must look like an entity id', () => {
  assert.throws(() => normalizeConfig({}), /entity/);
  assert.throws(() => normalizeConfig({ entity: 'temperature' }), /entity/);
  assert.throws(() => normalizeConfig(null), /Konfigurace/);
  assert.throws(() => normalizeConfig([]), /Konfigurace/);
});

test('invalid option values are rejected with a readable message', () => {
  const bad = [
    [{ count: 0 }, /count/],
    [{ count: 2.5 }, /count/],
    [{ count: '3' }, /count/],
    [{ interval_hours: 0 }, /interval_hours/],
    [{ interval_hours: -1 }, /interval_hours/],
    [{ hours_back: [] }, /hours_back/],
    [{ hours_back: [0, -1] }, /hours_back/],
    [{ hours_back: 'x' }, /hours_back/],
    [{ display_mode: 'diff' }, /display_mode/],
    [{ tolerance_minutes: 0 }, /tolerance_minutes/],
    [{ refresh_interval: -5 }, /refresh_interval/],
    [{ decimals: -1 }, /decimals/],
    [{ show_unit: 'yes' }, /show_unit/],
    [{ name: 5 }, /name/],
  ];
  for (const [extra, re] of bad) {
    assert.throws(() => cfg(extra), re, JSON.stringify(extra));
  }
});

test('defaults are applied', () => {
  const c = cfg();
  assert.equal(c.display_mode, 'absolute');
  assert.equal(c.decimals, 1);
  assert.equal(c.tolerance_minutes, 30);
  assert.equal(c.refresh_interval, 300);
  assert.equal(c.show_unit, true);
  assert.equal(c.show_current, true);
});

/* ---------- element behaviour (no DOM; Base class is a stub in Node) ---------- */

function makeCard(callWS, config = { entity: 'sensor.temp', name: 'Obývák' }) {
  const card = new TemperatureHistoryCard();
  Object.defineProperty(card, 'isConnected', { value: true });
  card._root = { innerHTML: '' };
  card.setConfig(config);
  const hass = {
    locale: cs,
    callWS,
    states: { 'sensor.temp': { state: '13.5', attributes: { unit_of_measurement: '°C' } } },
  };
  return { card, hass };
}

test('card: one history query, correct request, then values render', async () => {
  const calls = [];
  const { card, hass } = makeCard(async (msg) => {
    calls.push(msg);
    return { 'sensor.temp': [{ s: '14.1', lu: (Date.now() - 24 * H) / 1000 }, { s: '15.0', lu: (Date.now() - 48 * H) / 1000 }] };
  });
  card.hass = hass;
  card.hass = { ...hass }; // second hass update while the first query is in flight
  await card._loading;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].type, 'history/history_during_period');
  assert.deepEqual(calls[0].entity_ids, ['sensor.temp']);
  const html = card._root.innerHTML;
  assert.match(html, /Obývák/);
  assert.match(html, /13,5\u00a0°C/);
  assert.match(html, /14,1\u00a0°C/);
  assert.match(html, /15,0\u00a0°C/);
  card.disconnectedCallback();
});

test('card: hass updates do not re-query history within refresh_interval', async () => {
  let n = 0;
  const { card, hass } = makeCard(async () => ({ 'sensor.temp': (n++, []) }));
  card.hass = hass;
  await card._loading;
  for (let i = 0; i < 5; i++) card.hass = { ...hass, states: { 'sensor.temp': { state: String(20 + i), attributes: { unit_of_measurement: '°C' } } } };
  assert.equal(n, 1);
  assert.match(card._root.innerHTML, /24,0\u00a0°C/);
  card.disconnectedCallback();
});

test('card: config change reloads and drops stale in-flight results', async () => {
  let resolveFirst;
  let calls = 0;
  const { card, hass } = makeCard(() => {
    calls++;
    if (calls === 1) return new Promise((r) => (resolveFirst = r));
    return Promise.resolve({ 'sensor.temp': [{ s: '7', lu: (Date.now() - 24 * H) / 1000 }] });
  });
  card.hass = hass;
  const first = card._loading;
  card.setConfig({ entity: 'sensor.temp', hours_back: [0, 24] });
  resolveFirst({ 'sensor.temp': [{ s: '99', lu: (Date.now() - 24 * H) / 1000 }] });
  await first;
  card.hass = hass;
  await card._loading;
  assert.equal(calls, 2);
  assert.doesNotMatch(card._root.innerHTML, /99/);
  assert.match(card._root.innerHTML, /7,0/);
  card.disconnectedCallback();
});

test('card: failed history query shows current value and a note', async () => {
  const { card, hass } = makeCard(async () => {
    throw new Error('boom');
  });
  const warn = console.warn;
  console.warn = () => {};
  card.hass = hass;
  await card._loading;
  console.warn = warn;
  assert.match(card._root.innerHTML, /13,5/);
  assert.match(card._root.innerHTML, /nepodařilo/);
  card.disconnectedCallback();
});

test('card: only current value requested means no history query', () => {
  let n = 0;
  const { card, hass } = makeCard(async () => (n++, {}), { entity: 'sensor.temp', hours_back: [0] });
  card.hass = hass;
  assert.equal(n, 0);
  assert.match(card._root.innerHTML, /13,5/);
  card.disconnectedCallback();
});

test('card: invalid config renders a readable error', () => {
  const { card } = makeCard(async () => ({}), { count: 3 });
  assert.match(card._root.innerHTML, /Chybí povinná volba &quot;entity&quot;/);
});

test('card: timer is cleared on disconnect', () => {
  const { card } = makeCard(async () => ({}));
  assert.notEqual(card._timer, null);
  card.disconnectedCallback();
  assert.equal(card._timer, null);
});
