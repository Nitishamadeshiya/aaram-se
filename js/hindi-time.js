// Clock times the way they are said aloud in Hindi.
// "शाम पाँच" for 5:00 pm, "साढ़े पाँच" for half past, "डेढ़" for 1:30, "ढाई" for 2:30.

const HOURS_HI = ['बारह', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह'];
const HOURS_ROMAN = [
  'baarah', 'ek', 'do', 'teen', 'chaar', 'paanch',
  'chhah', 'saat', 'aath', 'nau', 'das', 'gyaarah',
];

/** Round a time to the nearest half hour. 4:44 becomes 4:30, 4:46 becomes 5:00. */
export function roundToHalfHour(date) {
  const rounded = new Date(date.getTime());
  const minutes = rounded.getMinutes();
  rounded.setMinutes(Math.round(minutes / 30) * 30, 0, 0);
  return rounded;
}

/** Part of the day, as a caregiver would say it. */
export function partOfDay(hour24) {
  if (hour24 >= 4 && hour24 < 12) return { hi: 'सुबह', roman: 'subah' };
  if (hour24 >= 12 && hour24 < 16) return { hi: 'दोपहर', roman: 'dopahar' };
  if (hour24 >= 16 && hour24 < 20) return { hi: 'शाम', roman: 'shaam' };
  return { hi: 'रात', roman: 'raat' };
}

/**
 * A time as spoken words, without the trailing "बजे" (the script adds that).
 * Returns the Hindi, the Roman Hindi and a plain English clock time.
 */
export function spokenTime(date) {
  const time = roundToHalfHour(date);
  const hour24 = time.getHours();
  const hour12 = hour24 % 12;
  const half = time.getMinutes() === 30;
  const part = partOfDay(hour24);

  let hi;
  let roman;
  if (!half) {
    hi = HOURS_HI[hour12];
    roman = HOURS_ROMAN[hour12];
  } else if (hour12 === 1) {
    hi = 'डेढ़';
    roman = 'dedh';
  } else if (hour12 === 2) {
    hi = 'ढाई';
    roman = 'dhai';
  } else {
    hi = `साढ़े ${HOURS_HI[hour12]}`;
    roman = `saadhe ${HOURS_ROMAN[hour12]}`;
  }

  const displayHour = hour12 === 0 ? 12 : hour12;
  const en = `${displayHour}:${half ? '30' : '00'} ${hour24 < 12 ? 'am' : 'pm'}`;

  return { hi: `${part.hi} ${hi}`, roman: `${part.roman} ${roman}`, en, at: time };
}
