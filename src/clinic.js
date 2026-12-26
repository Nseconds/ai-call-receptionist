// Shared clinic settings + IST time helpers. Inlined at the top of every Code node by the builder,
// so each node is self-contained in n8n and the same code is unit-tested here.
const CLINIC = {
  name: 'Smile Care Dental Clinic, Kozhikode',
  tzOffsetMin: 330, // India Standard Time, UTC+05:30, no daylight saving
  // day of week (0 = Sunday) -> [open, close] in minutes after midnight; lunch break below
  hours: { 1: [540, 1080], 2: [540, 1080], 3: [540, 1080], 4: [540, 1080], 5: [540, 1080], 6: [540, 780] },
  lunch: [780, 840],
  slotMin: 30,
  minNoticeMin: 120,
  maxDaysAhead: 30,
  services: { checkup: 30, cleaning: 45, filling: 60, 'root canal': 90, extraction: 45, braces: 30, whitening: 60 },
};

const istParts = (ms) => {
  const d = new Date(ms + CLINIC.tzOffsetMin * 60000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
};
const istDate = (ms) => { const p = istParts(ms); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
/** 'YYYY-MM-DD' + minutes after IST midnight -> UTC epoch ms */
const istToMs = (date, min) => Date.parse(`${date}T00:00:00Z`) + (min - CLINIC.tzOffsetMin) * 60000;
const hhmm = (min) => { const h = Math.floor(min / 60), m = min % 60; const ap = h >= 12 ? 'PM' : 'AM'; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`; };
const isoIST = (ms) => { const p = istParts(ms); return `${istDate(ms)}T${String(Math.floor(p.min / 60)).padStart(2, '0')}:${String(p.min % 60).padStart(2, '0')}:00+05:30`; };
const durationFor = (service) => CLINIC.services[String(service || '').toLowerCase().trim()] ?? 30;
const normPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; };
/** Busy intervals [startMs, endMs] from Google Calendar items ({start:{dateTime}, end:{dateTime}}). */
const busyFrom = (events) => events.filter((e) => e && e.start && (e.start.dateTime || e.start.date)).map((e) => [
  Date.parse(e.start.dateTime || `${e.start.date}T00:00:00+05:30`),
  Date.parse(e.end?.dateTime || `${e.end?.date || e.start.date}T23:59:59+05:30`),
]);
/** Free start times (minutes after IST midnight) on a date for an appointment of `dur` minutes. */
function freeSlots(date, dur, busy, nowMs) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const open = CLINIC.hours[dow];
  if (!open) return [];
  const out = [];
  for (let t = open[0]; t + dur <= open[1]; t += CLINIC.slotMin) {
    const s = istToMs(date, t), e = s + dur * 60000;
    if (s < nowMs + CLINIC.minNoticeMin * 60000) continue;
    if (t < CLINIC.lunch[1] && t + dur > CLINIC.lunch[0]) continue;
    if (busy.some(([bs, be]) => s < be && e > bs)) continue;
    out.push(t);
  }
  return out;
}
