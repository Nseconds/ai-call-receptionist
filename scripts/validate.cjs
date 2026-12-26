// Checks every workflow in workflows/ against n8n's real node definitions:
// node type and version exist, every parameter is defined and visible for the chosen
// options, option values are allowed, connections and $('Node') references point to real nodes.
//   npm i --no-save n8n-nodes-base n8n-workflow n8n-core && node scripts/validate.cjs
const fs = require('fs');
const path = require('path');
const pkg = require('n8n-nodes-base/package.json');
const nodeFiles = Object.fromEntries(pkg.n8n.nodes.map((f) => [path.basename(f, '.node.js'), f]));
const cache = {};

function loadDescription(type, version) {
  const short = type.replace('n8n-nodes-base.', '');
  const file = Object.entries(nodeFiles).find(([name, f]) => {
    if (cache[f] === undefined) {
      try { const m = require('n8n-nodes-base/' + f); const C = m[name] ?? Object.values(m).find((x) => typeof x === 'function'); cache[f] = new C(); } catch { cache[f] = null; }
    }
    const inst = cache[f];
    return inst && (inst.description?.name === short || (inst.nodeVersions && Object.values(inst.nodeVersions)[0].description.name === short));
  });
  if (!file) return { error: `unknown node type ${type}` };
  const inst = cache[file[1]];
  if (inst.nodeVersions) {
    const d = inst.nodeVersions[version]?.description ?? inst.nodeVersions[String(version)]?.description;
    return d ? { desc: d } : { error: `${type} has no version ${version} (has ${Object.keys(inst.nodeVersions)})` };
  }
  const vs = [].concat(inst.description.version);
  return vs.includes(version) ? { desc: inst.description } : { error: `${type} has no version ${version} (has ${vs})` };
}

function visible(p, params, version, root = params) {
  const check = (cond, show) =>
    Object.entries(cond || {}).every(([k, vals]) => {
      if (k === '@version') {
        const hit = vals.some((v) => (typeof v === 'object' && v._cnd ? evalCnd(v._cnd, version) : v == version));
        return show ? hit : !hit;
      }
      const val = k.startsWith('/') ? root[k.slice(1)] : params[k];
      const hit = vals.some((v) => (typeof v === 'object' && v?._cnd ? evalCnd(v._cnd, val) : v === val));
      if (val === undefined) return !show; // unknown value: treat show as hidden, hide as visible
      return show ? hit : !hit;
    });
  const d = p.displayOptions || {};
  return check(d.show, true) && (!d.hide || check(d.hide, false));
}
function evalCnd(c, v) {
  const [op, x] = Object.entries(c)[0];
  return { gte: v >= x, lte: v <= x, gt: v > x, lt: v < x, eq: v === x, not: v !== x, startsWith: String(v).startsWith(x), includes: String(v).includes(x), exists: v !== undefined }[op] ?? true;
}

function checkParams(props, params, version, where, errors, withDefaults, root) {
  // Fill defaults so displayOptions resolve like in the editor.
  const full = { ...params };
  const rootP = root ?? full;
  if (withDefaults) for (const p of props) if (!(p.name in full) && visible(p, full, version, rootP)) full[p.name] = p.default;
  for (const [k, v] of Object.entries(params)) {
    const cands = props.filter((p) => p.name === k);
    const p = cands.find((c) => visible(c, full, version, rootP));
    if (!cands.length) { errors.push(`${where}: unknown parameter "${k}"`); continue; }
    if (!p) { errors.push(`${where}: parameter "${k}" is not shown for these settings`); continue; }
    if (typeof v === 'string' && v.startsWith('=')) continue; // expression
    if (p.type === 'options' && p.options && !p.typeOptions?.loadOptionsMethod && !p.options.some((o) => o.value === v)) {
      errors.push(`${where}: "${k}" = ${JSON.stringify(v)} not in ${JSON.stringify(p.options.map((o) => o.value))}`);
    }
    if (p.type === 'collection' && v && typeof v === 'object') checkParams(p.options, v, version, `${where}.${k}`, errors, false, rootP);
    if (p.type === 'fixedCollection' && v && typeof v === 'object') {
      for (const [gk, gv] of Object.entries(v)) {
        const g = p.options.find((o) => o.name === gk);
        if (!g) { errors.push(`${where}.${k}: unknown group "${gk}"`); continue; }
        for (const entry of [].concat(gv)) checkParams(g.values, entry, version, `${where}.${k}.${gk}`, errors, true, rootP);
      }
    }
  }
}

let failed = 0;
for (const file of fs.readdirSync(path.join(__dirname, '..', 'workflows')).filter((f) => f.endsWith('.json'))) {
  const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflows', file), 'utf8'));
  const errors = [];
  const names = new Set(wf.nodes.map((n) => n.name));
  for (const n of wf.nodes) {
    const { desc, error } = loadDescription(n.type, n.typeVersion);
    if (error) { errors.push(`${n.name}: ${error}`); continue; }
    // Polling triggers get the "pollTimes" parameter added by n8n at runtime.
    const params = desc.polling ? Object.fromEntries(Object.entries(n.parameters).filter(([k]) => k !== 'pollTimes')) : n.parameters;
    checkParams(desc.properties, params, n.typeVersion, n.name, errors, true);
    const generic = n.parameters.authentication === 'genericCredentialType' ? n.parameters.genericAuthType : null;
    for (const [credType] of Object.entries(n.credentials || {})) {
      if (credType === generic) continue; // HTTP Request accepts any generic credential type
      if (!(desc.credentials || []).some((c) => c.name === credType)) errors.push(`${n.name}: credential type "${credType}" not accepted (accepts ${(desc.credentials || []).map((c) => c.name)})`);
    }
    for (const m of JSON.stringify(n.parameters).matchAll(/\$\('([^']+)'\)/g)) if (!names.has(m[1])) errors.push(`${n.name}: references unknown node "${m[1]}"`);
  }
  for (const [from, c] of Object.entries(wf.connections)) {
    if (!names.has(from)) errors.push(`connection from unknown node "${from}"`);
    for (const out of c.main) for (const l of out) if (!names.has(l.node)) errors.push(`connection to unknown node "${l.node}"`);
  }
  console.log(`${errors.length ? '✗' : '✓'} ${file} (${wf.nodes.length} nodes)`);
  errors.forEach((e) => console.log('   ', e));
  failed += errors.length;
}
process.exit(failed ? 1 : 0);
