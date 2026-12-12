const SOLAR_YEAR = 365.2587564814815;
const LUNAR_MONTH = 29.53058794607172;
const EPOCH = 1_954_168.050_623;
const EXCESS_THRESHOLD = 0.9076417607184055;
const FULL_MOON_OFFSET = 132.88764575732273;

type CalendarLabel = { en: string; mnw: string };

const months: CalendarLabel[] = [
  { en: "First Waso", mnw: "ပ-ဒ္ဂိုန်" },
  { en: "Tagu", mnw: "စဲ" },
  { en: "Kason", mnw: "ပသာ်" },
  { en: "Nayon", mnw: "ဇှ်ေ" },
  { en: "Waso", mnw: "ဒ္ဂိုန်" },
  { en: "Wagaung", mnw: "ခ္ဍဲသဳ" },
  { en: "Tawthalin", mnw: "ဘတ်" },
  { en: "Thadingyut", mnw: "ဝှ်" },
  { en: "Tazaungmon", mnw: "က္ထိုန်" },
  { en: "Nadaw", mnw: "မြေက္ကသဵု" },
  { en: "Pyatho", mnw: "ပုဟ်" },
  { en: "Tabodwe", mnw: "မာ်" },
  { en: "Tabaung", mnw: "ဖဝ်ရဂိုန်" },
  { en: "Late Tagu", mnw: "စဲ ကြဴ" },
  { en: "Late Kason", mnw: "ပသာ် ကြဴ" },
];
const secondWaso = { en: 'Second Waso', mnw: 'ဒု-ဒ္ဂိုန်' };
const weekdays = ['အဒိုတ်', 'စန်', 'အၚာ', 'ဗုဒ္ဓဝါ', 'ဗြဴဗ္တိ', 'သိုက်', 'သ္ၚိသဝ်'];

const solarHolidays: [month: number, day: number, since: number, name: CalendarLabel][] = [
  [1, 1, 0, { en: "New Year's Day", mnw: "တ္ၚဲမ္ၚဵုသၞာံတၟိ" }],
  [1, 4, 1948, { en: "Independence Day", mnw: "" }],
  [2, 12, 1947, { en: "Union Day", mnw: "တ္ၚဲကၟိန်ဍုၚ်" }],
  [3, 2, 1962, { en: "Peasants' Day", mnw: "" }],
  [3, 27, 1945, { en: "Resistance Day", mnw: "" }],
  [5, 1, 1923, { en: "Labour Day", mnw: "တ္ၚဲသၟာကမၠောန်" }],
  [7, 19, 1947, { en: "Martyrs' Day", mnw: "" }],
  [12, 25, 1752, { en: "Christmas Day", mnw: "" }],
  [12, 28, 2012, { en: "Mon Youth Day", mnw: "တ္ၚဲသၟတ်မန်" }],
];

const lunarHolidays: [month: number, day: number, name: CalendarLabel][] = [
  [2, 15, { en: "Buddha Day", mnw: "တ္ၚဲကျာ်ဒှ်" }],
  [2, 23, { en: "Hongsawatoi Fall Day", mnw: "တ္ၚဲဍုၚ်ဟံသာဝတီလီု" }],
  [3, 15, { en: "Maharsamaya Day", mnw: "တ္ၚဲညဳသာ မဟာသမယ" }],
  [4, 15, { en: "Start of Buddhist Lent", mnw: "တ္ၚဲကျာ်တွံဓဝ်ဓမ္မစက်" }],
  [5, 15, { en: "Mon Revolution Day", mnw: "တ္ၚဲပၠန်ဂတးမန်" }],
  [6, 15, { en: "Garudhamma Day", mnw: "တ္ၚဲဂရုဓမ္မ / တ္ၚဲဗဝ်သၟုတ်က္ၜၚ်" }],
  [7, 15, { en: "End of Buddhist Lent", mnw: "တ္ၚဲကျာ်တွံအဘိဓရ်" }],
  [8, 15, { en: "Tazaungdaing", mnw: "သ္ဘင်ကထိုန် ပူဇဴပၟတ်ပၞာင်" }],
  [10, 15, { en: "Mother's Day", mnw: "တ္ၚဲမိအံက်" }],
  [10, 23, { en: "Mon Blood Donation Day", mnw: "တ္ၚဲကဵုဒါန်ဆီမန်" }],
  [11, 3, { en: "Mon Poet Day", mnw: "တ္ၚဲအ္စာကဝိမန်" }],
  [11, 16, { en: "Mon National Day", mnw: "တ္ၚဲဂကူမန်" }],
  [12, 12, { en: "Mon Woman's Day", mnw: "တ္ၚဲညးဗြဴမန်" }],
  [12, 15, { en: "Phoragun Full Moon Day", mnw: "တ္ၚဲမအံက်" }],
];

function intercalation(year: number) {
  const months = year >= 1312 ? 8 : 4;
  let offset = year >= 1312 ? -0.5 : -1;
  if (year === 1377 || year === 1234) offset += 1;
  if (year === 1261) offset -= 1;

  let excess = (SOLAR_YEAR * (year + 3739)) % LUNAR_MONTH;
  if (excess < EXCESS_THRESHOLD * (12 - months)) excess += LUNAR_MONTH;
  const fullMoon = Math.round(SOLAR_YEAR * year + EPOCH - excess + FULL_MOON_OFFSET + offset);
  let leap = excess >= LUNAR_MONTH - EXCESS_THRESHOLD * months;
  if ([1263, 1264, 1344, 1345].includes(year)) leap = !leap;
  return { fullMoon, leap };
}

function lunarDate(julianDay: number) {
  const year = Math.floor((julianDay - 0.5 - EPOCH) / SOLAR_YEAR);
  const current = intercalation(year);
  let gap = 1;
  let previous = intercalation(year - gap);
  while (!previous.leap && gap < 5) {
    gap++;
    previous = intercalation(year - gap);
  }

  const leapDays = current.leap ? Math.floor(((current.fullMoon - previous.fullMoon) % 354) / 31) : 0;
  const common = current.leap ? 0 : 1;
  const firstDay = previous.fullMoon + 354 * gap - 102;
  const yearLength = 354 + (current.leap ? 30 : 0) + leapDays;
  const late = Math.floor((julianDay - firstDay) / yearLength);
  const dayOfYear = julianDay - firstDay + 1 - late * yearLength;
  const adjustment = Math.floor((dayOfYear + 423) / 512);
  const monthIndex = Math.floor((dayOfYear + (common * 30 - leapDays) * adjustment + 29.26) / 29.544);
  const afterNayon = Math.floor((monthIndex + 12) / 16);
  const afterFirstWaso = Math.floor((monthIndex + 11) / 16);
  const day = dayOfYear - Math.floor(29.544 * monthIndex - 29.26) - leapDays * afterNayon + common * afterFirstWaso * 30;
  const month = monthIndex + afterFirstWaso * 3 - afterNayon * 4 + 12 * late;
  const length = 30 - month % 2 + (month === 3 ? leapDays : 0);
  const monthName = month === 4 && current.leap ? secondWaso : months[month];
  return { year, month, monthName, day, length };
}

function newYearHoliday(julianDay: number, year: number, month: number): CalendarLabel | undefined {
  const transition = SOLAR_YEAR * (year + Math.floor(month / 13)) + EPOCH;
  const turn = Math.round(transition);
  const entering = Math.round(transition - (year >= 1312 ? 2.169918982 : 2.1675));
  if (julianDay === turn + 1) return { en: "Mon New Year's Day", mnw: 'တ္ၚဲမ္ၚဵုသၞာံတၟိမန်' };
  if (julianDay === turn) return { en: 'Thingyan Atat', mnw: 'တ္ၚဲအတးတိုန်' };
  if (julianDay > entering && julianDay < turn) return { en: 'Thingyan Akyat', mnw: 'တ္ၚဲကြာပ်သၞာံ' };
  if (julianDay === entering) return { en: 'Thingyan Akya', mnw: 'တ္ၚဲအတးစှ်ေ' };
  if (julianDay === entering - 1) return { en: 'Thingyan Akyo', mnw: 'တ္ၚဲဒစးအတး' };
}

function monNumber(value: number) {
  return String(value).replace(/\d/g, digit => '၀၁၂၃၄၅၆၇၈၉'[Number(digit)]);
}

function moonPhase(day: number, length: number): CalendarLabel {
  if (day === 15) return { en: 'Full moon', mnw: 'ပေၚ်' };
  if (day === length) return { en: 'New moon', mnw: 'အိုတ်' };
  return day < 15 ? { en: 'Waxing', mnw: 'မံက်' } : { en: 'Waning', mnw: 'စွေက်' };
}

export function monCalendarDay(date: Date) {
  const civilYear = date.getFullYear();
  if (!Number.isFinite(civilYear) || civilYear < 1900 || civilYear > 2100) return null;

  const julianDay = Date.UTC(civilYear, date.getMonth(), date.getDate()) / 86_400_000 + 2_440_588;
  const { year, month, monthName, day, length } = lunarDate(julianDay);
  const sasana = year + (month === 1 || (month === 2 && day <= 15) ? 1181 : 1182);
  const phase = moonPhase(day, length);
  const fortnight = day > 15 ? day - 15 : day;
  const lunarDay = day === 15 || day === length ? phase.mnw : `${phase.mnw} ${monNumber(fortnight)}`;

  const holidays: CalendarLabel[] = [];
  const newYear = newYearHoliday(julianDay, year, month);
  if (newYear) holidays.push(newYear);
  for (const [m, d, since, name] of solarHolidays) {
    if (date.getMonth() + 1 === m && date.getDate() === d && civilYear >= since) holidays.push(name);
  }
  for (const [m, d, name] of lunarHolidays) {
    if (month === m && day === d) holidays.push(name);
  }

  let observance: CalendarLabel | undefined;
  if ([8, 15, 23, length].includes(day)) observance = { en: 'Uposatha Day', mnw: 'တ္ၚဲသဳ' };
  if ([7, 14, 22, length - 1].includes(day)) observance = { en: 'Sabbath Eve', mnw: 'တ္ၚဲတိင်' };

  return {
    weekday: `တ္ၚဲ${weekdays[date.getDay()]}`,
    lunarDate: `${monthName.mnw} · ${lunarDay}`,
    month: monthName.en,
    phase: phase.en,
    fortnight,
    sakarat: year,
    sasana,
    years: `ကောဇာ ${monNumber(year)} / သာသနာ ${monNumber(sasana)}`,
    holidays,
    observance,
  };
}
