// Code node "Build report": today's calls + Gemini scores -> one Telegram message for the clinic.
const today = istDate(Date.now());
const calls = $('Read calls').all().map((i) => i.json).filter((r) => String(r.date).slice(0, 10) === today);
let scores = [];
try {
  const text = $input.first().json.candidates?.[0]?.content?.parts?.[0]?.text ?? '[]';
  scores = JSON.parse(text);
} catch { scores = []; }
const avg = (k) => (scores.length ? (scores.reduce((s, x) => s + (Number(x[k]) || 0), 0) / scores.length).toFixed(1) : '-');
const booked = calls.filter((c) => c.booked === 'yes').length;
const minutes = Math.round(calls.reduce((s, c) => s + (Number(c.seconds) || 0), 0) / 60);
const issues = scores.filter((s) => (Number(s.correct) || 0) < 4 || (Number(s.polite) || 0) < 4).slice(0, 5);
const lines = [
  `📞 ${CLINIC.name} — calls on ${today}`,
  `Calls: ${calls.length} · booked: ${booked} · talk time: ${minutes} min`,
  `AI quality (1-5): booking correct ${avg('correct')}, polite ${avg('polite')}, on topic ${avg('on_topic')}`,
  ...(issues.length ? ['Check these calls:', ...issues.map((s) => `• ${s.call_id}: ${s.note}`)] : ['No problem calls today.']),
];
return [{ json: { text: lines.join('\n'), calls: calls.length, booked } }];
