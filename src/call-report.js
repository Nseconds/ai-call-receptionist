// Code node "Call report": Vapi end-of-call-report -> one row for the Calls sheet. Other events are ignored.
return $input.all().flatMap((item) => {
  const msg = (item.json.body ?? item.json).message ?? {};
  if (msg.type !== 'end-of-call-report') return [];
  const call = msg.call ?? {};
  const started = msg.startedAt ?? call.startedAt, ended = msg.endedAt ?? call.endedAt;
  const secs = started && ended ? Math.round((Date.parse(ended) - Date.parse(started)) / 1000) : '';
  const transcript = String(msg.transcript ?? msg.artifact?.transcript ?? '');
  return [{ json: {
    date: started ? isoIST(Date.parse(started)) : isoIST(Date.now()),
    call_id: call.id ?? '',
    caller: call.customer?.number ?? '',
    seconds: secs,
    ended_reason: msg.endedReason ?? '',
    summary: String(msg.summary ?? msg.analysis?.summary ?? '').slice(0, 1000),
    booked: /book_appointment/.test(JSON.stringify(msg.messages ?? msg.artifact?.messages ?? [])) ? 'yes' : 'no',
    transcript: transcript.slice(0, 30000),
  } }];
});
