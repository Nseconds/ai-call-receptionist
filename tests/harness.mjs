// Runs an n8n Code-node script ("Run once for all items") outside n8n.
// $input.all() returns the given items; $('Node').all()/first() return items of other nodes.
// src/clinic.js is prepended, exactly as the builder does. `now` fixes Date.now() for the run.
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

export function runCode(file, input, nodes = {}, now) {
  const src = read('clinic.js') + '\n' + read(file);
  const wrap = (items) => ({ all: () => items, first: () => items[0], item: items[0] });
  const $input = wrap(input.map((json) => ({ json })));
  const $ = (name) => {
    if (!(name in nodes)) throw new Error(`test did not provide node "${name}"`);
    return wrap(nodes[name].map((json) => ({ json })));
  };
  const real = Date.now;
  if (now) Date.now = () => Date.parse(now);
  try {
    return new Function('$input', '$', src)($input, $);
  } finally {
    Date.now = real;
  }
}
