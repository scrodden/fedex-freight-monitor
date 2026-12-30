// Saves the current estimate to data/estimates.csv when it has changed. Runs the same calculations as the page.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const parse = t => {
  const rows = []; let row = [], v = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { v += c; i++; } else q = false; } else v += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(v); v = ''; }
    else if (c === '\n') { row.push(v.replace(/\r$/, '')); rows.push(row); row = []; v = ''; }
    else v += c; }
  if (v || row.length) { row.push(v); rows.push(row); }
  const [h, ...b] = rows.filter(r => r.length > 1);
  return b.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
};
const load = f => parse(fs.readFileSync(path.join(root, 'data', f + '.csv'), 'utf8'));
const calcs = {}, cache = {};
const src = fs.readFileSync(path.join(root, 'page.js'), 'utf8');
const end = src.indexOf('const B=v=>');
if (end < 0) throw new Error('page.js layout changed');
new Function('dash', 'd3', src.slice(0, end).replace(/^\(\(\)=>\{/, ''))({ calc: (id, o) => { calcs[id] = o; } }, { range: (a, b) => Array.from({ length: b - a }, (_, i) => a + i) });
const get = id => cache[id] ??= calcs[id] ? calcs[id].fn(...calcs[id].inputs.map(get)) : load(id);
const model = 'v5 last year plus growth and guidance', file = path.join(root, 'data', 'estimates.csv');
const cols = ['date', 'quarter', 'model', 'diesel', 'volume_pct', 'price_pct', 'fuel_pct', 'revenue_m', 'op_income_m', 'eps'];
const past = load('estimates'), diesel = get('diesel').at(-1), date = new Date().toISOString().slice(0, 10);
let out = '';
for (const f of get('forecast').slice(0, 2)) {
  const a = get('assume').find(r => r.quarter === f.quarter), u = get('fuelq').find(r => r.quarter === f.quarter);
  const row = { date, quarter: f.quarter, model, diesel: diesel.diesel, volume_pct: +a.volume_mid, price_pct: +a.base_mid, fuel_pct: u.effect_pct.toFixed(1), revenue_m: (f.mid / 1e6).toFixed(0), op_income_m: f.op_income_m.toFixed(0), eps: f.eps.toFixed(2) };
  if (![row.revenue_m, row.op_income_m, row.eps].every(x => Number.isFinite(+x))) throw new Error('Bad estimate for ' + f.quarter);
  const last = past.filter(r => r.quarter === f.quarter).at(-1);
  if (last && cols.slice(2).every(c => String(last[c]) === String(row[c]))) continue;
  out += cols.map(c => row[c]).join(',') + '\n';
}
if (process.argv.includes('--print')) { for (const id of ['forecast', 'fuelprofit', 'fuelsens', 'summary']) console.log(id, JSON.stringify(get(id), null, 1)); }
else if (out) { fs.appendFileSync(file, out); console.log(out); } else console.log('Estimate unchanged');
