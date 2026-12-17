const c = require('./crossing.js');
const assert = require('assert');
assert.strictEqual(Math.round(c.northPart(10, 0)), 10);
assert.strictEqual(c.northPart(10, 180), 0);
assert.strictEqual(Math.round(c.northPart(10, 45)*10)/10, 7.1);
assert.strictEqual(c.zonedTime('2026-12-17', 7).toISOString(), '2026-12-17T12:00:00.000Z');
assert.strictEqual(c.zonedTime('2026-07-17', 7).toISOString(), '2026-07-17T11:00:00.000Z');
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
