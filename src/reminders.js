// Code node "Build reminders": tomorrow's appointments -> one SMS per patient.
return $input.all().map((i) => i.json).filter((e) => e && e.start?.dateTime).flatMap((e) => {
  const m = String(e.description || '').match(/Phone:\s*\+?(\d{10,13})/);
  if (!m) return [];
  const s = Date.parse(e.start.dateTime);
  const name = String(e.summary || '').split(':').slice(1).join(':').trim() || 'there';
  return [{ json: { to: '+' + m[1], body: `Hi ${name}, reminder: your ${String(e.summary).split(':')[0]} at ${CLINIC.name} is tomorrow at ${hhmm(istParts(s).min)}. Reply or call us to reschedule.` } }];
});
