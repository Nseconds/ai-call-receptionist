// Generates the n8n workflows in workflows/ from the tested Code-node scripts in src/.
// Every Code node = src/clinic.js (settings + time helpers) + its own script.
//   node scripts/build-workflows.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const id = (s) => { const h = createHash('sha1').update(s).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`; };
const CAL = { googleCalendarOAuth2Api: { id: 'REPLACE_ME', name: 'Google Calendar account' } };
const SHEETS = { googleSheetsOAuth2Api: { id: 'REPLACE_ME', name: 'Google Sheets account' } };
const TWILIO = { twilioApi: { id: 'REPLACE_ME', name: 'Twilio account' } };
const TG = { telegramApi: { id: 'REPLACE_ME', name: 'Telegram bot' } };
const GEMINI = { httpHeaderAuth: { id: 'REPLACE_ME', name: 'Gemini API key (x-goog-api-key)' } };
const CALENDAR = { __rl: true, value: 'primary', mode: 'id' };
const SHEET_URL = 'https://docs.google.com/spreadsheets/d/REPLACE_WITH_YOUR_SHEET_ID/edit';

const node = (wf, name, type, ver, pos, parameters, extra = {}) => ({ id: id(wf + name), name, type: `n8n-nodes-base.${type}`, typeVersion: ver, position: pos, parameters, ...extra });
const code = (wf, name, pos, file) => node(wf, name, 'code', 2, pos, { jsCode: read('src/clinic.js') + '\n' + read(`src/${file}`) });
const webhook = (wf, path, pos = [0, 300]) => node(wf, 'Vapi webhook', 'webhook', 2, pos,
  { httpMethod: 'POST', path, responseMode: 'responseNode', options: {} }, { webhookId: id('hook' + path) });
const respond = (wf, name, pos, toolCallExpr, resultExpr) => node(wf, name, 'respondToWebhook', 1.1, pos, {
  respondWith: 'json',
  responseBody: `={{ JSON.stringify({ results: [{ toolCallId: ${toolCallExpr}, result: ${resultExpr} }] }) }}`,
  options: {},
});
const calendarGetAll = (wf, name, pos, minExpr, maxExpr, extraOpts = {}) => node(wf, name, 'googleCalendar', 1.3, pos, {
  operation: 'getAll', calendar: CALENDAR, returnAll: true, timeMin: minExpr, timeMax: maxExpr,
  options: { recurringEventHandling: 'expand', orderBy: 'startTime', ...extraOpts },
}, { credentials: CAL, alwaysOutputData: true });
const sheetsAppend = (wf, name, pos, tab, cols) => node(wf, name, 'googleSheets', 4.5, pos, {
  operation: 'append',
  documentId: { __rl: true, value: SHEET_URL, mode: 'url' },
  sheetName: { __rl: true, value: tab, mode: 'name' },
  columns: {
    mappingMode: 'defineBelow', value: cols, matchingColumns: [],
    schema: Object.keys(cols).map((c) => ({ id: c, displayName: c, required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true })),
  },
  options: {},
}, { credentials: SHEETS });
const ifOk = (wf, name, pos, field) => node(wf, name, 'if', 2.2, pos, {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(wf + name + field), leftValue: `={{ $json.${field} }}`, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and',
  },
  options: {},
});
const link = (...pairs) => {
  const c = {};
  for (const [from, to, out = 0] of pairs) {
    c[from] ??= { main: [] };
    while (c[from].main.length <= out) c[from].main.push([]);
    c[from].main[out].push({ node: to, type: 'main', index: 0 });
  }
  return c;
};
const PARSE = 'Parse tool call';
const DAY = (field) => `={{ $('${PARSE}').first().json.args.date + 'T00:00:00+05:30' }}`;
const DAY_END = `={{ $('${PARSE}').first().json.args.date + 'T23:59:59+05:30' }}`;
const workflows = {};

// 1. check_availability -------------------------------------------------------------------------
{
  const w = 'check-availability';
  workflows[w] = { name: 'AI Receptionist · tool: check_availability', nodes: [
    webhook(w, 'vapi/check-availability'),
    code(w, PARSE, [220, 300], 'parse-tool-calls.js'),
    calendarGetAll(w, 'Events that day', [440, 300], DAY(), DAY_END),
    code(w, 'Find free slots', [660, 300], 'availability.js'),
    respond(w, 'Reply to Vapi', [880, 300], '$json.toolCallId', '$json.result'),
  ], connections: link(['Vapi webhook', PARSE], [PARSE, 'Events that day'], ['Events that day', 'Find free slots'], ['Find free slots', 'Reply to Vapi']) };
}

// 2. book_appointment ---------------------------------------------------------------------------
{
  const w = 'book-appointment';
  const B = "$('Check slot').first().json";
  workflows[w] = { name: 'AI Receptionist · tool: book_appointment', nodes: [
    webhook(w, 'vapi/book-appointment'),
    code(w, PARSE, [220, 300], 'parse-tool-calls.js'),
    calendarGetAll(w, 'Events that day', [440, 300], DAY(), DAY_END),
    code(w, 'Check slot', [660, 300], 'booking-check.js'),
    ifOk(w, 'Slot free?', [880, 300], 'ok'),
    node(w, 'Create event', 'googleCalendar', 1.3, [1100, 200], {
      calendar: CALENDAR, start: `={{ ${B}.startISO }}`, end: `={{ ${B}.endISO }}`,
      additionalFields: { summary: `={{ ${B}.summary }}`, description: `={{ ${B}.description }}` },
    }, { credentials: CAL }),
    sheetsAppend(w, 'Log booking', [1320, 200], 'Bookings', {
      booked_at: '={{ $now.toISO() }}', name: `={{ ${B}.name }}`, phone: `={{ ${B}.phone }}`, service: `={{ ${B}.service }}`,
      date: `={{ ${B}.date }}`, time: `={{ ${B}.time }}`, event_id: "={{ $('Create event').first().json.id }}", status: 'booked',
    }),
    node(w, 'SMS confirmation', 'twilio', 1, [1540, 200], {
      from: '+10000000000', to: `={{ '+' + ${B}.phone }}`,
      message: `={{ 'Booked: ' + ${B}.service + ' at Smile Care Dental Clinic on ' + ${B}.date + ' at ' + ${B}.time + '. Call us to change it.' }}`,
      options: {},
    }, { credentials: TWILIO, disabled: true, onError: 'continueRegularOutput', notes: 'Enable after adding a Twilio number.' }),
    respond(w, 'Reply booked', [1760, 200], `${B}.toolCallId`, `'Booked ' + ${B}.service + ' for ' + ${B}.name + ' on ' + ${B}.date + ' at ' + ${B}.time + '. A confirmation message will follow.'`),
    respond(w, 'Reply not free', [1100, 420], '$json.toolCallId', '$json.result'),
  ], connections: link(['Vapi webhook', PARSE], [PARSE, 'Events that day'], ['Events that day', 'Check slot'], ['Check slot', 'Slot free?'],
    ['Slot free?', 'Create event', 0], ['Slot free?', 'Reply not free', 1], ['Create event', 'Log booking'], ['Log booking', 'SMS confirmation'], ['SMS confirmation', 'Reply booked']) };
}

// 3. cancel / reschedule ------------------------------------------------------------------------
{
  const w = 'change-appointment';
  const F = "$('Find booking').first().json";
  workflows[w] = { name: 'AI Receptionist · tools: cancel_appointment, reschedule_appointment', nodes: [
    webhook(w, 'vapi/change-appointment'),
    code(w, PARSE, [220, 300], 'parse-tool-calls.js'),
    calendarGetAll(w, 'Upcoming events', [440, 300], '={{ $now.toISO() }}', '={{ $now.plus({ days: 31 }).toISO() }}'),
    code(w, 'Find booking', [660, 300], 'find-booking.js'),
    ifOk(w, 'Found?', [880, 300], 'found'),
    node(w, 'Cancel or move?', 'switch', 3.2, [1100, 200], {
      rules: { values: [
        { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, conditions: [{ id: id(w + 'c'), leftValue: '={{ $json.action }}', rightValue: 'cancel', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' }, renameOutput: true, outputKey: 'cancel' },
        { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, conditions: [{ id: id(w + 'r'), leftValue: '={{ $json.action }}', rightValue: 'reschedule', operator: { type: 'string', operation: 'equals' } }], combinator: 'and' }, renameOutput: true, outputKey: 'reschedule' },
      ] },
      options: {},
    }),
    node(w, 'Delete event', 'googleCalendar', 1.3, [1320, 120], { operation: 'delete', calendar: CALENDAR, eventId: `={{ ${F}.eventId }}`, options: {} }, { credentials: CAL }),
    respond(w, 'Reply cancelled', [1540, 120], `${F}.toolCallId`, `'Cancelled the appointment on ' + ${F}.current + '.'`),
    respond(w, 'Reply reschedule', [1320, 300], `${F}.toolCallId`,
      `'Found the booking on ' + ${F}.current + '. Check availability for the new date, book the new time with book_appointment, then cancel this one with cancel_appointment.'`),
    respond(w, 'Reply not found', [1100, 440], '$json.toolCallId', '$json.result'),
  ], connections: link(['Vapi webhook', PARSE], [PARSE, 'Upcoming events'], ['Upcoming events', 'Find booking'], ['Find booking', 'Found?'],
    ['Found?', 'Cancel or move?', 0], ['Found?', 'Reply not found', 1], ['Cancel or move?', 'Delete event', 0], ['Cancel or move?', 'Reply reschedule', 1], ['Delete event', 'Reply cancelled']) };
}

// 4. take_message -------------------------------------------------------------------------------
{
  const w = 'take-message';
  const P = `$('${PARSE}').first().json`;
  workflows[w] = { name: 'AI Receptionist · tool: take_message', nodes: [
    webhook(w, 'vapi/take-message'),
    code(w, PARSE, [220, 300], 'parse-tool-calls.js'),
    sheetsAppend(w, 'Log message', [440, 300], 'Messages', {
      time: '={{ $now.toISO() }}', name: `={{ ${P}.args.name }}`, phone: `={{ ${P}.args.phone || ${P}.caller }}`, message: `={{ ${P}.args.message }}`, status: 'new',
    }),
    respond(w, 'Reply to Vapi', [660, 300], `${P}.toolCallId`, "'Message saved. The clinic will call back during opening hours.'"),
  ], connections: link(['Vapi webhook', PARSE], [PARSE, 'Log message'], ['Log message', 'Reply to Vapi']) };
}

// 5. call events (end-of-call report -> Calls sheet) ---------------------------------------------
{
  const w = 'call-events';
  const cols = Object.fromEntries(['date', 'call_id', 'caller', 'seconds', 'ended_reason', 'summary', 'booked', 'transcript'].map((c) => [c, `={{ $json.${c} }}`]));
  workflows[w] = { name: 'AI Receptionist · call log (Vapi end-of-call report)', nodes: [
    node(w, 'Vapi events', 'webhook', 2, [0, 300], { httpMethod: 'POST', path: 'vapi/events', responseMode: 'onReceived', options: {} }, { webhookId: id('hookevents') }),
    code(w, 'Call report', [220, 300], 'call-report.js'),
    sheetsAppend(w, 'Log call', [440, 300], 'Calls', cols),
  ], connections: link(['Vapi events', 'Call report'], ['Call report', 'Log call']) };
}

// 6. nightly call scoring + report ----------------------------------------------------------------
{
  const w = 'nightly-report';
  const SYSTEM = 'You review phone calls handled by an AI receptionist for a dental clinic (open Mon-Fri 9:00-18:00, Sat 9:00-13:00, lunch 13:00-14:00). For each call give integer scores 1-5: correct (was the booking or answer right), polite, on_topic, and a one-line note. Return a JSON array of {call_id, correct, polite, on_topic, note}.';
  workflows[w] = { name: 'AI Receptionist · nightly call report', nodes: [
    node(w, 'Every night 21:00', 'scheduleTrigger', 1.2, [0, 300], { rule: { interval: [{ field: 'cronExpression', expression: '0 21 * * *' }] } }),
    node(w, 'Read calls', 'googleSheets', 4.5, [220, 300], {
      documentId: { __rl: true, value: SHEET_URL, mode: 'url' }, sheetName: { __rl: true, value: 'Calls', mode: 'name' }, options: {},
    }, { credentials: SHEETS, alwaysOutputData: true }),
    node(w, 'Score calls (Gemini)', 'httpRequest', 4.2, [440, 300], {
      method: 'POST', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendBody: true, specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({ systemInstruction: { parts: [{ text: ${JSON.stringify(SYSTEM)} }] }, contents: [{ role: 'user', parts: [{ text: JSON.stringify($('Read calls').all().map(i => i.json).filter(r => String(r.date).slice(0, 10) === $now.setZone('Asia/Kolkata').toISODate()).map(r => ({ call_id: r.call_id, booked: r.booked, transcript: String(r.transcript).slice(0, 6000) }))) }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } }) }}`,
      options: { timeout: 60000 },
    }, { credentials: GEMINI, executeOnce: true, retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 }),
    code(w, 'Build report', [660, 300], 'nightly-summary.js'),
    node(w, 'Send to clinic (Telegram)', 'telegram', 1.2, [880, 300], { chatId: 'REPLACE_WITH_CHAT_ID', text: '={{ $json.text }}', additionalFields: {} }, { credentials: TG }),
  ], connections: link(['Every night 21:00', 'Read calls'], ['Read calls', 'Score calls (Gemini)'], ['Score calls (Gemini)', 'Build report'], ['Build report', 'Send to clinic (Telegram)']), settings: { executionOrder: 'v1', timezone: 'Asia/Kolkata' } };
}

// 7. reminders the evening before ----------------------------------------------------------------
{
  const w = 'reminders';
  workflows[w] = { name: 'AI Receptionist · reminders for tomorrow', nodes: [
    node(w, 'Every day 18:00', 'scheduleTrigger', 1.2, [0, 300], { rule: { interval: [{ field: 'cronExpression', expression: '0 18 * * *' }] } }),
    calendarGetAll(w, "Tomorrow's appointments", [220, 300],
      "={{ $now.setZone('Asia/Kolkata').plus({ days: 1 }).startOf('day').toISO() }}", "={{ $now.setZone('Asia/Kolkata').plus({ days: 1 }).endOf('day').toISO() }}"),
    code(w, 'Build reminders', [440, 300], 'reminders.js'),
    node(w, 'Send SMS', 'twilio', 1, [660, 300], { from: '+10000000000', to: '={{ $json.to }}', message: '={{ $json.body }}', options: {} },
      { credentials: TWILIO, disabled: true, onError: 'continueRegularOutput', notes: 'Enable after adding a Twilio number.' }),
  ], connections: link(['Every day 18:00', "Tomorrow's appointments"], ["Tomorrow's appointments", 'Build reminders'], ['Build reminders', 'Send SMS']), settings: { executionOrder: 'v1', timezone: 'Asia/Kolkata' } };
}

mkdirSync(new URL('../workflows/', import.meta.url), { recursive: true });
let i = 1;
for (const [file, wf] of Object.entries(workflows)) {
  const out = { name: wf.name, nodes: wf.nodes, connections: wf.connections, active: false, settings: wf.settings ?? { executionOrder: 'v1', timezone: 'Asia/Kolkata' }, pinData: {}, meta: { templateCredsSetupCompleted: false } };
  writeFileSync(new URL(`../workflows/${i}-${file}.json`, import.meta.url), JSON.stringify(out, null, 2) + '\n');
  console.log(`workflows/${i++}-${file}.json  ${wf.nodes.length} nodes`);
}
