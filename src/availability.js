// Code node "Find free slots": calendar events of the requested day -> a sentence the voice agent can read.
const req = $('Parse tool call').first().json;
const date = String(req.args.date || '').slice(0, 10);
const now = Date.now();
let result;
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  result = 'Please ask the caller which date they want, then call check_availability with date as YYYY-MM-DD.';
} else if (istToMs(date, 0) > now + CLINIC.maxDaysAhead * 86400000) {
  result = `We only book up to ${CLINIC.maxDaysAhead} days ahead. Please suggest an earlier date.`;
} else {
  const dur = durationFor(req.args.service);
  const busy = busyFrom($input.all().map((i) => i.json));
  const slots = freeSlots(date, dur, busy, now);
  result = slots.length
    ? `Free times on ${date} for a ${dur}-minute ${req.args.service || 'appointment'}: ${slots.slice(0, 6).map(hhmm).join(', ')}${slots.length > 6 ? `, and ${slots.length - 6} more` : ''}.`
    : `No free times on ${date}${CLINIC.hours[new Date(`${date}T00:00:00Z`).getUTCDay()] ? '' : ' (the clinic is closed that day)'}. Offer another day.`;
}
return [{ json: { toolCallId: req.toolCallId, result } }];
