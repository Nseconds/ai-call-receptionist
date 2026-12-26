// Code node "Check slot": is the requested time valid and still free? Outputs ok + event fields or a reason.
const req = $('Parse tool call').first().json;
const a = req.args;
const date = String(a.date || '').slice(0, 10);
const [h, m] = String(a.time || '').split(':').map(Number);
const phone = normPhone(a.phone || req.caller);
const dur = durationFor(a.service);
const fail = (why) => [{ json: { ok: false, toolCallId: req.toolCallId, result: why } }];
if (!a.name || String(a.name).trim().length < 2) return fail('Ask for the caller\'s full name before booking.');
if (phone.length < 10) return fail('Ask for a 10-digit mobile number before booking.');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(h)) return fail('Need date as YYYY-MM-DD and time as HH:MM (24-hour).');
const t = h * 60 + (m || 0);
const busy = busyFrom($input.all().map((i) => i.json));
const free = freeSlots(date, dur, busy, Date.now());
if (!free.includes(t)) {
  const near = free.filter((x) => Math.abs(x - t) <= 180).slice(0, 3).map(hhmm);
  return fail(`${hhmm(t)} on ${date} is not available.${near.length ? ` Nearest free times: ${near.join(', ')}.` : ' Offer another day.'}`);
}
const start = istToMs(date, t);
return [{ json: {
  ok: true, toolCallId: req.toolCallId, name: String(a.name).trim(), phone, service: a.service || 'checkup', date, time: hhmm(t),
  startISO: isoIST(start), endISO: isoIST(start + dur * 60000),
  summary: `${a.service || 'Checkup'}: ${String(a.name).trim()}`,
  description: `Phone: +${phone}\nService: ${a.service || 'checkup'}\nNotes: ${a.notes || '-'}\nBooked by: AI receptionist`,
} }];
