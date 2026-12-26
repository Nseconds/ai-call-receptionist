import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCode } from './harness.mjs';

// Monday 2027-01-04, 08:00 IST (02:30 UTC). The clinic opens 09:00-18:00, lunch 13:00-14:00, 2 h notice.
const NOW = '2027-01-04T02:30:00Z';
const ev = (start, end, extra = {}) => ({ id: start, start: { dateTime: start }, end: { dateTime: end }, ...extra });
const call = (name, args, caller = '+919876543210') => ({
  body: { message: { type: 'tool-calls', call: { customer: { number: caller } }, toolCallList: [{ id: 'tc1', function: { name, arguments: args } }] } },
});
const parsed = (name, args) => runCode('parse-tool-calls.js', [call(name, args)]);

test('parses Vapi tool calls, including JSON-string arguments', () => {
  const out = runCode('parse-tool-calls.js', [call('check_availability', JSON.stringify({ date: '2027-01-04' }))]);
  assert.deepEqual(out[0].json, { toolCallId: 'tc1', name: 'check_availability', args: { date: '2027-01-04' }, caller: '+919876543210' });
});

test('availability skips the 2-hour notice, lunch and busy times', () => {
  const req = parsed('check_availability', { date: '2027-01-04', service: 'checkup' }).map((i) => i.json);
  const busy = [ev('2027-01-04T11:00:00+05:30', '2027-01-04T12:00:00+05:30')];
  const r = runCode('availability.js', busy, { 'Parse tool call': req }, NOW)[0].json.result;
  assert.match(r, /^Free times on 2027-01-04 for a 30-minute checkup: 10:00 AM, 10:30 AM, 12:00 PM, 12:30 PM, 2:00 PM, 2:30 PM, and \d+ more\.$/);
  assert.doesNotMatch(r, /9:30 AM|11:00 AM|1:00 PM/);
});

test('availability: Sunday is closed, Saturday ends at 1 PM, far dates refused', () => {
  const sun = parsed('check_availability', { date: '2027-01-10' }).map((i) => i.json);
  assert.match(runCode('availability.js', [], { 'Parse tool call': sun }, NOW)[0].json.result, /closed that day/);
  const sat = parsed('check_availability', { date: '2027-01-09', service: 'root canal' }).map((i) => i.json);
  assert.match(runCode('availability.js', [], { 'Parse tool call': sat }, NOW)[0].json.result, /9:00 AM, 9:30 AM, 10:00 AM, 10:30 AM, 11:00 AM, 11:30 AM\./);
  const far = parsed('check_availability', { date: '2027-03-01' }).map((i) => i.json);
  assert.match(runCode('availability.js', [], { 'Parse tool call': far }, NOW)[0].json.result, /30 days ahead/);
});

test('booking: valid slot gives IST event times; taken slot gives nearby options', () => {
  const ok = parsed('book_appointment', { name: 'Anjali Nair', date: '2027-01-05', time: '10:30', service: 'cleaning' }).map((i) => i.json);
  const b = runCode('booking-check.js', [], { 'Parse tool call': ok }, NOW)[0].json;
  assert.equal(b.ok, true);
  assert.equal(b.startISO, '2027-01-05T10:30:00+05:30');
  assert.equal(b.endISO, '2027-01-05T11:15:00+05:30');
  assert.equal(b.phone, '919876543210');
  assert.match(b.description, /Phone: \+919876543210/);

  const taken = runCode('booking-check.js', [ev('2027-01-05T10:00:00+05:30', '2027-01-05T11:00:00+05:30')], { 'Parse tool call': ok }, NOW)[0].json;
  assert.equal(taken.ok, false);
  assert.match(taken.result, /10:30 AM on 2027-01-05 is not available\. Nearest free times: /);
});

test('booking refuses missing name, bad phone and lunch time', () => {
  const noName = parsed('book_appointment', { date: '2027-01-05', time: '10:00' }).map((i) => i.json);
  assert.match(runCode('booking-check.js', [], { 'Parse tool call': noName }, NOW)[0].json.result, /full name/);
  const lunch = parsed('book_appointment', { name: 'Ravi', date: '2027-01-05', time: '13:30' }).map((i) => i.json);
  assert.equal(runCode('booking-check.js', [], { 'Parse tool call': lunch }, NOW)[0].json.ok, false);
  const badPhone = runCode('parse-tool-calls.js', [call('book_appointment', { name: 'Ravi', date: '2027-01-05', time: '10:00' }, '123')]).map((i) => i.json);
  assert.match(runCode('booking-check.js', [], { 'Parse tool call': badPhone }, NOW)[0].json.result, /10-digit/);
});

test('find booking matches the caller by phone, earliest first', () => {
  const req = parsed('cancel_appointment', {}).map((i) => i.json);
  const events = [
    ev('2027-01-07T15:00:00+05:30', '2027-01-07T15:30:00+05:30', { description: 'Phone: +919876543210' }),
    ev('2027-01-06T09:00:00+05:30', '2027-01-06T09:30:00+05:30', { description: 'Phone: +919876543210' }),
    ev('2027-01-05T09:00:00+05:30', '2027-01-05T09:30:00+05:30', { description: 'Phone: +911111111111' }),
  ];
  const f = runCode('find-booking.js', events, { 'Parse tool call': req }, NOW)[0].json;
  assert.equal(f.found, true);
  assert.equal(f.action, 'cancel');
  assert.equal(f.current, '2027-01-06 at 9:00 AM');
  const none = runCode('find-booking.js', [], { 'Parse tool call': req }, NOW)[0].json;
  assert.equal(none.found, false);
});

test('call report keeps only end-of-call reports', () => {
  const report = { body: { message: { type: 'end-of-call-report', startedAt: '2027-01-04T04:00:00Z', endedAt: '2027-01-04T04:02:30Z',
    endedReason: 'customer-ended-call', summary: 'Booked a cleaning.', transcript: 'AI: Hello…',
    call: { id: 'call_1', customer: { number: '+919876543210' } }, messages: [{ role: 'tool_calls', toolCalls: [{ function: { name: 'book_appointment' } }] }] } } };
  const rows = runCode('call-report.js', [report, { body: { message: { type: 'status-update' } } }]);
  assert.equal(rows.length, 1);
  assert.deepEqual({ ...rows[0].json, transcript: undefined }, {
    date: '2027-01-04T09:30:00+05:30', call_id: 'call_1', caller: '+919876543210', seconds: 150,
    ended_reason: 'customer-ended-call', summary: 'Booked a cleaning.', booked: 'yes', transcript: undefined,
  });
});

test('nightly report summarises calls and flags weak ones', () => {
  const calls = [
    { date: '2027-01-04T10:00:00+05:30', call_id: 'c1', seconds: 120, booked: 'yes' },
    { date: '2027-01-04T11:00:00+05:30', call_id: 'c2', seconds: 60, booked: 'no' },
    { date: '2027-01-03T11:00:00+05:30', call_id: 'old', seconds: 600, booked: 'yes' },
  ];
  const gem = { candidates: [{ content: { parts: [{ text: JSON.stringify([
    { call_id: 'c1', correct: 5, polite: 5, on_topic: 5, note: 'fine' },
    { call_id: 'c2', correct: 2, polite: 5, on_topic: 4, note: 'gave a time outside opening hours' }]) }] } }] };
  const r = runCode('nightly-summary.js', [gem], { 'Read calls': calls }, '2027-01-04T15:30:00Z')[0].json;
  assert.equal(r.calls, 2);
  assert.match(r.text, /Calls: 2 · booked: 1 · talk time: 3 min/);
  assert.match(r.text, /booking correct 3\.5/);
  assert.match(r.text, /c2: gave a time outside opening hours/);
});

test('reminders build one SMS per patient with a phone number', () => {
  const out = runCode('reminders.js', [
    ev('2027-01-05T10:30:00+05:30', '2027-01-05T11:15:00+05:30', { summary: 'cleaning: Anjali Nair', description: 'Phone: +919876543210' }),
    ev('2027-01-05T12:00:00+05:30', '2027-01-05T12:30:00+05:30', { summary: 'Staff meeting', description: '' }),
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].json, { to: '+919876543210', body: 'Hi Anjali Nair, reminder: your cleaning at Smile Care Dental Clinic, Kozhikode is tomorrow at 10:30 AM. Reply or call us to reschedule.' });
});
