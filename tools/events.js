// Reads the club's CourtReserve calendar (private iCal link in the ICAL_URL secret)
// and writes out/events.json with ONLY public highlights for the website's "Up next".
// Left out on purpose: private events, court rentals, "Unavailable" blocks and daily group play.
const fs = require('fs');
const OUT = process.env.OUT_DIR || 'out';
const DAYS = 45;
const SKIP = /private event|court rental|unavailable|group play|play with a coach/i;

function unfold(t) { return t.replace(/\r?\n[ \t]/g, ''); }
function field(b, k) {
  const m = b.match(new RegExp('^' + k + '[^:\\n]*:(.*)$', 'm'));
  return m ? m[1].trim().replace(/\\,/g, ',').replace(/\\n/g, ' ').replace(/\;/g, ';') : '';
}
function parseDate(s) {
  const m = s.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/);
  return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}
function et(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}
function build(ics, now = new Date()) {
  const end = new Date(now.getTime() + DAYS * 86400000);
  const seen = new Set(), list = [];
  for (const b of unfold(ics).split('BEGIN:VEVENT').slice(1)) {
    const title = field(b, 'SUMMARY'), s = parseDate(field(b, 'DTSTART')), e = parseDate(field(b, 'DTEND'));
    if (!title || !s || SKIP.test(title)) continue;
    if (e < now || s > end) continue;
    const key = title + '|' + s.toISOString();
    if (seen.has(key)) continue;
    seen.add(key);
    const cat = field(b, 'CATEGORIES').replace(/^\d+:\s*/, '');
    const rooms = field(b, 'DESCRIPTION');
    list.push({ title, start: et(s), end: e ? et(e) : null, cat, where: /indoor/i.test(rooms) && !/outdoor/i.test(rooms) ? 'Indoor' : /outdoor/i.test(rooms) && !/indoor/i.test(rooms) ? 'Outdoor' : '' });
  }
  list.sort((a, b) => a.start.localeCompare(b.start));
  return { updated: now.toISOString(), events: list };
}
module.exports = { build };
if (require.main === module) {
  (async () => {
    const url = process.env.ICAL_URL;
    let ics;
    if (process.env.ICAL_FILE) ics = fs.readFileSync(process.env.ICAL_FILE, 'utf8');
    else {
      if (!url) { console.error('ICAL_URL is not set'); process.exit(1); }
      const r = await fetch(url);
      if (!r.ok) { console.error('calendar fetch failed', r.status); process.exit(1); }
      ics = await r.text();
    }
    const out = build(ics);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(OUT + '/events.json', JSON.stringify(out));
    console.log('events.json:', out.events.length, 'events');
  })();
}
