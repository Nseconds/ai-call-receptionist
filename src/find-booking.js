// Code node "Find booking": upcoming events -> the caller's booking (matched by phone in the description).
const req = $('Parse tool call').first().json;
const phone = normPhone(req.args.phone || req.caller);
const events = $input.all().map((i) => i.json).filter((e) => e && e.id);
const mine = events.filter((e) => String(e.description || '').replace(/\D/g, '').includes(phone))
  .sort((x, y) => Date.parse(x.start?.dateTime) - Date.parse(y.start?.dateTime));
if (!phone || phone.length < 10 || !mine.length) {
  return [{ json: { found: false, toolCallId: req.toolCallId, result: 'I could not find an upcoming booking for that phone number. Ask the caller to confirm the number.' } }];
}
const e = mine[0];
const s = Date.parse(e.start.dateTime);
return [{ json: {
  found: true, toolCallId: req.toolCallId, eventId: e.id, action: req.name === 'cancel_appointment' ? 'cancel' : 'reschedule',
  current: `${istDate(s)} at ${hhmm(istParts(s).min)}`, args: req.args,
} }];
