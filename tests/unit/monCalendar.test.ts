import assert from 'node:assert/strict';
import test from 'node:test';
import { monCalendarDay } from '../../src/lib/monCalendar';

function calendar(iso: string) {
  const day = monCalendarDay(new Date(`${iso}T00:00:00`));
  assert.ok(day);
  return day;
}

test('Mon dates use the same local civil day as the weekly timetable', () => {
  const day = calendar('2026-12-12');
  assert.equal(day.weekday, 'တ္ၚဲသ္ၚိသဝ်');
  assert.equal(day.lunarDate, 'မြေက္ကသဵု · မံက် ၃');
  assert.equal(day.years, 'ကောဇာ ၁၃၈၈ / သာသနာ ၂၅၇၀');
  assert.deepEqual(monCalendarDay(new Date(2026, 11, 12, 23, 59)), day);
});

test('lunar and solar festivals can share a day and respect first-year rules', () => {
  assert.deepEqual(calendar('2024-02-12').holidays.map(name => name.en), ['Union Day', 'Mon Poet Day']);
  assert.deepEqual(calendar('2025-02-13').holidays, [{ en: 'Mon National Day', mnw: 'တ္ၚဲဂကူမန်' }]);
  assert.ok(!calendar('2011-12-28').holidays.some(name => name.en === 'Mon Youth Day'));
  assert.ok(calendar('2012-12-28').holidays.some(name => name.en === 'Mon Youth Day'));
});

test('Thingyan precedes the new Sakarat year, while Sasana changes after the Kason full moon', () => {
  assert.deepEqual([13, 14, 15, 16, 17].map(day => calendar(`2024-04-${day}`).holidays[0].en), [
    'Thingyan Akyo', 'Thingyan Akya', 'Thingyan Akyat', 'Thingyan Atat', "Mon New Year's Day",
  ]);
  assert.equal(calendar('2024-04-16').sakarat, 1385);
  assert.equal(calendar('2024-04-17').sakarat, 1386);
  assert.equal(calendar('2024-05-22').lunarDate, 'ပသာ် · ပေၚ်');
  assert.equal(calendar('2024-05-22').sasana, 2567);
  assert.equal(calendar('2024-05-23').sasana, 2568);
});

test('Buddhist Lent starts in Second Waso in a leap year', () => {
  const first = calendar('2023-07-02');
  const second = calendar('2023-08-01');
  assert.equal(first.month, 'First Waso');
  assert.deepEqual(first.holidays, []);
  assert.equal(second.month, 'Second Waso');
  assert.equal(second.holidays[0].en, 'Start of Buddhist Lent');
});

test('Uposatha and Sabbath Eve follow both short and long lunar months', () => {
  for (const [eve, moon] of [['2024-01-09', '2024-01-10'], ['2026-12-08', '2026-12-09']]) {
    assert.equal(calendar(eve).observance?.en, 'Sabbath Eve');
    assert.equal(calendar(moon).observance?.en, 'Uposatha Day');
    assert.equal(calendar(moon).phase, 'New moon');
  }
  assert.equal(calendar('2026-12-17').observance?.mnw, 'တ္ၚဲသဳ');
});

test('invalid and unsupported dates omit the Mon calendar', () => {
  assert.ok(calendar('1900-01-01'));
  assert.ok(calendar('2100-12-31'));
  assert.equal(monCalendarDay(new Date(1899, 11, 31)), null);
  assert.equal(monCalendarDay(new Date(2101, 0, 1)), null);
  assert.equal(monCalendarDay(new Date(NaN)), null);
});
