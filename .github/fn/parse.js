/* Turns a spoken sentence into { text, sec, day, time } for Shani.
   sec: work | personal | food | dispatches | bookings | null (null = ask)
   day: YYYY-MM-DD (India time), time: "4:00 PM" or null */
const IST = 330 * 60e3;
const pad = n => String(n).padStart(2, '0');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SEC = { work: 'work', office: 'work', official: 'work', personal: 'personal', home: 'personal', food: 'food', dispatch: 'dispatches', dispatches: 'dispatches', booking: 'bookings', bookings: 'bookings' };
const SECW = '(work|office|official|personal|home|food|dispatch(?:es)?|bookings?)';
const TAIL = '(?:\\s+(?:section|block|list|box|tasks?|part|column))?';

function istToday(now) { const d = new Date(now + IST); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) }
const dkey = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const plus = (d, n) => new Date(d.getTime() + n * 864e5);
const num = w => ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 })[w] || +w;

function parse(input, now = Date.now()) {
  let t = ' ' + String(input || '').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim() + ' ';
  const cut = re => { const m = t.match(re); if (m) t = t.replace(re, ' '); return m };

  /* section */
  let sec = null, m;
  m = cut(new RegExp(`[,.]?\\s*(?:and\\s+)?(?:please\\s+)?(?:put|add|save|write|keep|note|move)\\s+(?:it|this|that|them)?\\s*(?:in|into|to|under|on|in the|to the)?\\s*(?:the\\s+|my\\s+)?${SECW}${TAIL}\\b`, 'i'));
  if (!m) m = cut(new RegExp(`^\\s*(?:in|into|to|under)?\\s*(?:the\\s+|my\\s+)?${SECW}${TAIL}\\s*[:,\\-–]\\s*`, 'i'));
  if (!m) m = cut(new RegExp(`[,.]?\\s+(?:in|into|to|under)\\s+(?:the\\s+|my\\s+)?${SECW}${TAIL}[.!]?\\s*$`, 'i'));
  if (m) sec = SEC[m[1].toLowerCase()];

  /* time */
  let time = null;
  const NUMW = '(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
  m = cut(new RegExp(`\\s(?:at|by|@)?\\s*${NUMW}(?:[:.](\\d{2}))?\\s*(a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)(?=[\\s,.!]|$)(?:\\s+(?:in the\\s+)?(?:morning|evening|afternoon|night))?`, 'i'));
  let h, mi, ap;
  if (m) { h = num(m[1].toLowerCase()); mi = m[2] ? +m[2] : 0; ap = /p/i.test(m[3]) ? 'PM' : 'AM' }
  else {
    m = cut(new RegExp(`\\s(?:at|by|@)\\s*${NUMW}(?:[:.](\\d{2}))?(?:\\s*o'?\\s?clock)?(?:\\s+(?:in the\\s+)?(morning|evening|afternoon|night|tonight))?(?=[\\s,.!]|$)`, 'i'));
    if (m) {
      h = num(m[1].toLowerCase()); mi = m[2] ? +m[2] : 0;
      if (h > 12 && h < 24) { ap = 'PM'; h -= 12 } else if (h === 0) { h = 12; ap = 'AM' }
      else if (m[3]) ap = /morning/i.test(m[3]) ? 'AM' : 'PM';
      else ap = h >= 7 && h <= 11 ? 'AM' : 'PM';
    }
  }
  if (h && h >= 1 && h <= 12 && mi >= 0 && mi < 60) time = `${h}:${pad(mi)} ${ap}`;

  /* day */
  const t0 = istToday(now); let day = t0;
  const MW = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const mon = s => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
  const dated = (dd, mo) => { let d = new Date(Date.UTC(t0.getUTCFullYear(), mo, dd)); if (d < t0) d = new Date(Date.UTC(t0.getUTCFullYear() + 1, mo, dd)); return d };
  if (cut(/\s(?:on\s+)?(?:the\s+)?day after tomorrow\b/i)) day = plus(t0, 2);
  else if (cut(/\s(?:for\s+|on\s+)?tomorrow\b/i)) day = plus(t0, 1);
  else if (cut(/\s(?:for\s+)?(?:today|tonight)\b/i)) day = t0;
  else if ((m = cut(new RegExp(`\\s(?:on\\s+|for\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MW}\\b`, 'i')))) day = dated(+m[1], mon(m[2]));
  else if ((m = cut(new RegExp(`\\s(?:on\\s+|for\\s+)?${MW}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i')))) day = dated(+m[2], mon(m[1]));
  else if ((m = cut(/\s(?:on\s+|for\s+)?(next|this|coming)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i))) {
    const w = WDAYS.indexOf(m[2].toLowerCase()); let n = (w - t0.getUTCDay() + 7) % 7; if (n === 0) n = 7; day = plus(t0, n);
  }
  else if ((m = cut(/\s(?:in|after)\s+(\d{1,2}|two|three|four|five|six|seven)\s+days?\b/i))) day = plus(t0, num(m[1].toLowerCase()));
  else if ((m = cut(/\s(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/i))) { let d = new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth(), +m[1])); if (d < t0) d = new Date(Date.UTC(t0.getUTCFullYear(), t0.getUTCMonth() + 1, +m[1])); day = d }

  /* a second pass for a section said after the date or time ("… tomorrow in work") */
  if (!sec) {
    m = cut(new RegExp(`[,.]?\\s+(?:in|into|to|under)\\s+(?:the\\s+|my\\s+)?${SECW}${TAIL}[.!]?\\s*$`, 'i'));
    if (m) sec = SEC[m[1].toLowerCase()];
  }

  let text = t.replace(/^\s*(?:shani|remind me to|add|note)\s*[:,]?\s+/i, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s,.:;\-–]+|[\s,.:;\-–]+$/g, '').replace(/\s+(?:and|to|on|at|for)$/i, '').trim();
  if (text) text = text[0].toUpperCase() + text.slice(1);
  return { text, sec, day: dkey(day), time };
}

const SEC_NAME = { work: 'Work', personal: 'Personal', food: 'Food', dispatches: 'Dispatches', bookings: 'Bookings' };
function sayDay(day, now = Date.now()) {
  const t0 = dkey(istToday(now)), t1 = dkey(plus(istToday(now), 1));
  const [y, mo, d] = day.split('-').map(Number), dt = new Date(Date.UTC(y, mo - 1, d));
  const nice = `${WDAYS[dt.getUTCDay()][0].toUpperCase() + WDAYS[dt.getUTCDay()].slice(1)}, ${d} ${['January','February','March','April','May','June','July','August','September','October','November','December'][mo - 1]}`;
  return day === t0 ? 'today' : day === t1 ? `tomorrow, ${nice}` : nice;
}
module.exports = { parse, sayDay, SEC, SEC_NAME };
