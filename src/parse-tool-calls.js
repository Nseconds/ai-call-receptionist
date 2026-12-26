// Code node "Parse tool call": Vapi server-tool webhook -> one item per tool call.
// Vapi sends {message: {type: 'tool-calls', toolCallList: [{id, function: {name, arguments}}], call: {customer: {number}}}}.
return $input.all().flatMap((item) => {
  const body = item.json.body ?? item.json;
  const msg = body.message ?? body;
  const calls = msg.toolCallList ?? msg.toolCalls ?? [];
  const caller = msg.call?.customer?.number ?? msg.customer?.number ?? '';
  return calls.map((c) => {
    let args = c.function?.arguments ?? c.arguments ?? {};
    if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
    return { json: { toolCallId: c.id, name: c.function?.name ?? c.name, args, caller } };
  });
});
