// Plays a whole booking conversation against your n8n webhooks, the way Vapi would call them.
// Use it to test the workflows before connecting Vapi.
//   N8N_URL=http://localhost:5678 node scripts/simulate-call.mjs [YYYY-MM-DD]
const base = (process.env.N8N_URL || 'http://localhost:5678').replace(/\/$/, '');
const test = process.env.N8N_TEST ? '/webhook-test' : '/webhook';
const tomorrow = new Date(Date.now() + 86400000 + 330 * 60000).toISOString().slice(0, 10);
const date = process.argv[2] || tomorrow;
const caller = '+919876543210';
let n = 0;
async function tool(path, name, args) {
  const body = { message: { type: 'tool-calls', call: { customer: { number: caller } }, toolCallList: [{ id: `sim-${++n}`, function: { name, arguments: args } }] } };
  const r = await fetch(`${base}${test}/vapi/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(async () => ({ raw: await r.text() }));
  const result = j.results?.[0]?.result ?? JSON.stringify(j);
  console.log(`\n→ ${name}(${JSON.stringify(args)})\n← ${result}`);
  return result;
}
const avail = await tool('check-availability', 'check_availability', { date, service: 'cleaning' });
const m = avail.match(/(\d{1,2}):(\d{2}) (AM|PM)/);
if (!m) process.exit(0);
const h = (Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0);
const time = `${String(h).padStart(2, '0')}:${m[2]}`;
await tool('book-appointment', 'book_appointment', { name: 'Test Patient', phone: '9876543210', date, time, service: 'cleaning', notes: 'simulated call' });
await tool('book-appointment', 'book_appointment', { name: 'Second Caller', phone: '9123456780', date, time, service: 'cleaning' });
await tool('change-appointment', 'cancel_appointment', { phone: '9876543210' });
await tool('take-message', 'take_message', { name: 'Test Patient', message: 'Please call me about braces prices.' });
