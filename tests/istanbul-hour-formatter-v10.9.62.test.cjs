'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadWeather } = require('./lib/meteoroloji-kosum.cjs');

const source = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const app = loadWeather(source);
const zones = ['Europe/Istanbul', 'Europe/Berlin', 'America/New_York', 'Australia/Lord_Howe',
  'Asia/Kolkata', 'Pacific/Kiritimati', 'Europe/Istanbul'];
const instants = [
  '2026-03-08T06:59:59Z', '2026-03-08T07:00:00Z',
  '2026-03-29T00:59:59Z', '2026-03-29T01:00:00Z',
  '2026-10-03T15:29:59Z', '2026-10-03T15:30:00Z',
  '2026-10-25T00:59:59Z', '2026-10-25T01:00:00Z',
  '2026-11-01T05:59:59Z', '2026-11-01T06:00:00Z',
  '2026-12-01T00:15:00+05:30',
];

function referenceHour(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });
  return Number(formatter.formatToParts(date).find(part => part.type === 'hour').value);
}

let count = 0;
for (const zone of zones) {
  app.activeLocationTimeZone = zone;
  for (const iso of instants) {
    const date = new app.Date(iso);
    const expected = referenceHour(date, zone);
    assert.equal(app.istanbulHour(date), expected, `${zone} Date ${iso}`);
    assert.equal(app.istanbulHour(iso), expected, `${zone} ISO ${iso}`);
    count += 2;
  }
  for (const invalid of [null, undefined, '', 'not-a-date', new app.Date(NaN)]) {
    assert.equal(app.istanbulHour(invalid), null, `${zone} invalid date`);
    count++;
  }
}

app.activeLocationTimeZone = 'America/New_York';
assert.equal(app.istanbulHour('2026-03-08T02:30'), null, 'nonexistent wall-clock hour');
app.activeLocationTimeZone = 'Invalid/Timezone';
assert.throws(() => app.istanbulHour(new app.Date(instants[0])), { name: 'RangeError' });
app.activeLocationTimeZone = 'Europe/Istanbul';
assert.equal(app.istanbulHour(new app.Date(instants[0])), referenceHour(new Date(instants[0]), 'Europe/Istanbul'),
  'valid zone after an invalid zone');

console.log(`istanbulHour formatter: ${count + 3}/${count + 3} PASS`);
