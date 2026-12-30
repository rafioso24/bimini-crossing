const c = require('./crossing.js');
const assert = require('assert');
assert.strictEqual(Math.round(c.northPart(10, 0)), 10);
assert.strictEqual(c.northPart(10, 180), 0);
assert.strictEqual(Math.round(c.northPart(10, 45)*10)/10, 7.1);
assert.strictEqual(c.zonedTime('2026-12-17', 7).toISOString(), '2026-12-17T12:00:00.000Z');
assert.strictEqual(c.zonedTime('2026-07-17', 7).toISOString(), '2026-07-17T11:00:00.000Z');
assert.deepStrictEqual(c.longestCalm([false, false, true, false, false, false]), [3, 5]);
assert.deepStrictEqual(c.longestCalm([false, false, false]), [0, 2]);
assert.strictEqual(c.longestCalm([true, true]), null);
{
  // Calm until 12, rough from 1 PM: still a go, but the best hours must say so.
  const time = Array.from({ length: 24 }, (_, i) => `2030-01-10T${String(i).padStart(2, '0')}:00`);
  const wind = [{ hourly: { time, wind_speed_10m: time.map((_, i) => i > 12 ? 25 : 8), wind_gusts_10m: time.map(() => 10), wind_direction_10m: time.map(() => 135) } }];
  const marine = [{ hourly: { time, wave_height: time.map(() => 1.5), wave_period: time.map(() => 7) } }];
  const b = c.analyze({ wind, marine, alerts: { features: [] } })[0].boats['35 ft Contender'];
  assert.strictEqual(b.verdict, 'go');
  assert.strictEqual(b.nRough, 4);
  assert.deepStrictEqual(b.best, { from: 7, to: 12 });
  assert.deepStrictEqual(b.reasons, ['Rough hours: Wind up to 25 kt (max 18)']);
}
console.log('best hours tests pass');
(async () => {
  const days = c.analyze(await c.fetchAll(fetch, c.daysSinceMonday()));
  for (const d of days) console.log(d.date, d.past?'past ':d.early?'early':'     ', JSON.stringify(d.worst), Object.entries(d.boats).map(([n,b])=>`${n}:${b.verdict}`).join(' '), '|', d.boats['35 ft Contender'].reasons.join('; '));
})();
const h = (s, d) => ({ u: s * Math.sin(d * Math.PI / 180), v: s * Math.cos(d * Math.PI / 180) });
assert.strictEqual(c.windDir([h(10, 0)]).compass, 'N');
assert.strictEqual(c.windDir([h(10, 350), h(10, 10)]).compass, 'N');
assert.strictEqual(c.windDir([h(10, 225)]).compass, 'SW');
assert.strictEqual(c.windDir([h(10, 40)]).compass, 'NE');
console.log('direction tests pass');
