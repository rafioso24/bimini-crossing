// Bimini crossing logic. Used by index.html and by test.js (node).
const CONFIG = {
  tz: 'America/New_York',
  windowStart: 7,   // 7 AM
  windowEnd: 16,    // 4 PM (inclusive)
  firmDays: 5,      // days after this are an "early look"
  // Route points, Miami to Bimini. The worst value across all points counts.
  points: [
    { name: 'Government Cut', lat: 25.76, lon: -80.08 },
    { name: 'West wall of Gulf Stream', lat: 25.75, lon: -79.90 },
    { name: 'Mid Gulf Stream', lat: 25.73, lon: -79.62 },
    { name: 'Off Bimini', lat: 25.72, lon: -79.35 },
  ],
  zones: ['AMZ651', 'AMZ671'],
  boats: {
    '35 ft Contender': { wave: 3, period: 5, wind: 18, gust: 25, north: 12, advisory: 'caution' },
    '25 ft Contender': { wave: 2, period: 6, wind: 12, gust: 18, north: 7, advisory: 'nogo' },
  },
  minWaveForPeriod: 1, // period rule only applies when waves are at least this big (ft)
};

function urls(pastDays = 0) {
  const lat = CONFIG.points.map(p => p.lat).join(',');
  const lon = CONFIG.points.map(p => p.lon).join(',');
  const common = `latitude=${lat}&longitude=${lon}&timezone=${encodeURIComponent(CONFIG.tz)}&forecast_days=16&past_days=${pastDays}`;
  return {
    wind: `https://api.open-meteo.com/v1/forecast?${common}&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=kn`,
    marine: `https://marine-api.open-meteo.com/v1/marine?${common}&hourly=wave_height,wave_period&length_unit=imperial`,
    alerts: `https://api.weather.gov/alerts/active?zone=${CONFIG.zones.join(',')}`,
  };
}

// Links to Open-Meteo's own pages, filled in with the same points and settings.
function docsUrls(points = CONFIG.points) {
  const lat = points.map(p => p.lat).join(',');
  const lon = points.map(p => p.lon).join(',');
  const common = `latitude=${lat}&longitude=${lon}&timezone=${encodeURIComponent(CONFIG.tz)}&forecast_days=16`;
  return {
    wind: `https://open-meteo.com/en/docs?${common}&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&wind_speed_unit=kn`,
    marine: `https://open-meteo.com/en/docs/marine-weather-api?${common}&hourly=wave_height,wave_period&length_unit=imperial`,
  };
}

async function fetchAll(fetchFn = fetch, pastDays = 0) {
  const u = urls(pastDays);
  const get = async (url, opts) => {
    const r = await fetchFn(url, opts);
    if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
    return r.json();
  };
  const [wind, marine, alerts] = await Promise.all([
    get(u.wind), get(u.marine),
    get(u.alerts, { headers: { Accept: 'application/geo+json' } }).catch(e => ({ error: e.message, features: [] })),
  ]);
  return { wind: [].concat(wind), marine: [].concat(marine), alerts };
}

// North component of wind, in knots. Direction is where the wind comes FROM.
const northPart = (kt, dir) => Math.max(0, kt * Math.cos(dir * Math.PI / 180));
const r1 = x => Math.round(x * 10) / 10;

// Advisories that matter at sea. Anything Gale or worse is a no-go for both boats.
function advisoryLevel(event) {
  if (/gale|storm|hurricane|tropical/i.test(event)) return 'severe';
  if (/small craft|hazardous seas/i.test(event)) return 'sca';
  return null;
}

function analyze(data) {
  const times = data.wind[0].hourly.time;
  const days = new Map();
  times.forEach((t, i) => {
    const [date, clock] = t.split('T');
    const hour = +clock.slice(0, 2);
    if (hour < CONFIG.windowStart || hour > CONFIG.windowEnd) return;
    const h = { hour, wind: 0, gust: 0, north: 0, u: 0, v: 0, wave: null, period: null };
    data.wind.forEach(p => {
      const s = p.hourly.wind_speed_10m[i], g = p.hourly.wind_gusts_10m[i], d = p.hourly.wind_direction_10m[i];
      if (s == null) return;
      h.wind = Math.max(h.wind, s);
      h.gust = Math.max(h.gust, g ?? 0);
      h.north = Math.max(h.north, northPart(s, d));
      h.u += s * Math.sin(d * Math.PI / 180); h.v += s * Math.cos(d * Math.PI / 180);
    });
    data.marine.forEach(p => {
      const w = p.hourly.wave_height[i], per = p.hourly.wave_period[i];
      if (w == null) return;
      h.wave = Math.max(h.wave ?? 0, w);
      if (w >= CONFIG.minWaveForPeriod && per != null) h.period = Math.min(h.period ?? 99, per);
    });
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(h);
  });

  const alerts = (data.alerts.features || []).map(f => f.properties)
    .map(a => ({ event: a.event, level: advisoryLevel(a.event), area: a.areaDesc || '', start: new Date(a.onset || a.effective), end: new Date(a.ends || a.expires) }))
    .filter(a => a.level)
    .map(a => ({ ...a, key: `${a.event}|${a.end.toISOString()}` }))
    // NWS sends one alert per zone. Keep one per event and end time.
    .filter((a, i, all) => all.findIndex(b => b.key === a.key) === i);

  const today = todayISO();
  const list = [...days.entries()];
  const t0 = list.findIndex(([date]) => date >= today);
  return list.map(([date, hours], idx) => {
    const summary = hs => {
      const max = k => Math.max(...hs.map(h => h[k] ?? -1));
      const waves = hs.filter(h => h.wave != null);
      const periods = hs.filter(h => h.period != null).map(h => h.period);
      return {
        wind: r1(max('wind')), gust: r1(max('gust')), north: r1(max('north')),
        wave: waves.length ? r1(max('wave')) : null,
        period: periods.length ? r1(Math.min(...periods)) : null,
        ...windDir(hs),
      };
    };
    const worst = summary(hours);
    const dayStart = zonedTime(date, CONFIG.windowStart), dayEnd = zonedTime(date, CONFIG.windowEnd + 1);
    // Past days skip advisories: NWS only lists alerts that are active now.
    const dayAlerts = date < today ? [] : alerts.filter(a => a.start < dayEnd && a.end > dayStart);
    const boats = {};
    for (const [name, lim] of Object.entries(CONFIG.boats)) {
      // An hour is rough if it breaks any limit. A day passes when more than half its hours are not rough.
      const rough = hours.map(h => (h.wave != null && h.wave > lim.wave) || (h.period != null && h.period < lim.period)
        || h.wind > lim.wind || h.gust > lim.gust || h.north > lim.north);
      const clear = hours.filter((h, i) => !rough[i]);
      const nRough = rough.filter(Boolean).length;
      const passes = clear.length > hours.length / 2;
      // Stats show the hours you would cross in on a good day, and the whole day otherwise.
      const stats = passes && nRough ? summary(clear) : worst;
      const no = [], caution = [], info = [];
      if (worst.wave == null) caution.push('No wave forecast this far out');
      // Every limit the day breaks at some hour.
      const broken = [];
      if (worst.wave != null && worst.wave > lim.wave) broken.push(`Waves up to ${worst.wave} ft (max ${lim.wave})`);
      if (worst.period != null && worst.period < lim.period) broken.push(`Wave period down to ${worst.period} s (min ${lim.period})`);
      if (worst.wind > lim.wind) broken.push(`Wind up to ${worst.wind} kt (max ${lim.wind})`);
      if (worst.gust > lim.gust) broken.push(`Gusts up to ${worst.gust} kt (max ${lim.gust})`);
      if (worst.north > lim.north) broken.push(`North wind up to ${worst.north} kt against the Gulf Stream (max ${lim.north})`);
      if (!passes) no.push(`Rough ${nRough} of ${hours.length} hours`, ...broken);
      else info.push(...broken.map(b => `Rough hours: ${b}`));
      // Best hours to go: the longest run of calm hours.
      const run = passes ? longestCalm(rough) : null;
      const best = run && { from: hours[run[0]].hour, to: hours[run[1]].hour };
      for (const a of dayAlerts) {
        if (a.level === 'severe' || lim.advisory === 'nogo') no.push(`NWS ${a.event}`);
        else caution.push(`NWS ${a.event}`);
      }
      boats[name] = { verdict: no.length ? 'nogo' : caution.length ? 'caution' : 'go', reasons: [...no, ...caution, ...info], stats, rough, nRough, best };
    }
    return { date, past: date < today, early: idx - t0 >= CONFIG.firmDays, worst, hours, boats, alerts: dayAlerts };
  });
}

// First and last index of the longest run of calm hours, or null if every hour is rough.
function longestCalm(rough) {
  let best = null, start = null;
  rough.concat(true).forEach((r, i) => {
    if (!r && start == null) start = i;
    if (r && start != null) { if (!best || i - 1 - start > best[1] - best[0]) best = [start, i - 1]; start = null; }
  });
  return best;
}

// Average wind direction for a day, weighted by speed. Direction is where the wind comes FROM.
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function windDir(hours) {
  const u = hours.reduce((a, h) => a + h.u, 0), v = hours.reduce((a, h) => a + h.v, 0);
  if (!u && !v) return { dir: null, compass: null };
  const dir = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
  return { dir: Math.round(dir), compass: COMPASS[Math.round(dir / 45) % 8] };
}

// Today's date (YYYY-MM-DD) in CONFIG.tz.
const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: CONFIG.tz });

// Days since Monday, so the calendar's first week is full.
const daysSinceMonday = () => (new Date(todayISO() + 'T12:00:00').getDay() + 6) % 7;

// A Date for a wall-clock hour on a date in CONFIG.tz.
function zonedTime(date, hour) {
  const guess = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);
  const local = new Date(guess.toLocaleString('en-US', { timeZone: CONFIG.tz }));
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() + (utc - local));
}

if (typeof module !== 'undefined') module.exports = { CONFIG, longestCalm, docsUrls, r1, windDir, COMPASS, todayISO, daysSinceMonday, urls, fetchAll, analyze, northPart, zonedTime };
