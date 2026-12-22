// node server.mjs OUT [PORT]: the built page in OUT, and the API of SPEC.md and CHANGES.md, with extending and the history.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let tools = [
  { id: 1, name: 'Hammer', category: 'hand', borrower: null, due: null, repair: null },
  { id: 2, name: 'Rake', category: 'garden', borrower: 'Bruno', due: day(-3), repair: null },
  { id: 3, name: 'Drill', category: 'power', borrower: 'Ana', due: day(5), repair: null },
  { id: 4, name: 'handsaw', category: 'hand', borrower: null, due: null, repair: null },
  { id: 5, name: 'Circular saw', category: 'power', borrower: null, due: null, repair: null },
];
let next = 6;
const later = (date, n) => { const [y, m, d] = date.split('-').map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const event = (what, more = {}) => ({ date: day(0), what, borrower: null, due: null, note: null, ...more });
const history = new Map([
  [2, [{ ...event('lent', { borrower: 'Bruno', due: day(-3) }), date: day(-10) }]],
  [3, [{ ...event('lent', { borrower: 'Ana', due: day(5) }), date: day(-2) }]],
]);
const happened = (tool, e) => history.set(tool.id, [e, ...(history.get(tool.id) ?? [])]);
const deleted = new Map();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.json': 'application/json' };

const api = (method, url, body) => {
  const no = (status, error) => [status, { error }];
  if (url === '/api/tools' && method === 'GET') return [200, tools];
  if (url === '/api/tools' && method === 'POST') {
    const name = (body.name ?? '').trim();
    if (!name) return no(422, 'A tool needs a name');
    if (tools.some((t) => t.name.toLowerCase() === name.toLowerCase())) return no(422, `There is a ${name} already`);
    const tool = { id: next++, name, category: body.category, borrower: null, due: null, repair: null };
    tools.push(tool);
    return [201, tool];
  }
  const m = /^\/api\/tools\/(\d+)(?:\/(\w+))?$/.exec(url);
  if (m && method === 'POST' && m[2] === 'restore') {
    const back = deleted.get(+m[1]);
    if (!back) return no(404, 'It was not deleted');
    deleted.delete(back.id);
    tools.push(back);
    tools.sort((a, b) => a.id - b.id);
    return [200, back];
  }
  const tool = m && tools.find((t) => t.id === +m[1]);
  if (!tool) return no(404, 'There is no such tool');
  if (method === 'DELETE' && !m[2]) {
    if (tool.borrower) return no(409, `${tool.name} is lent to ${tool.borrower}`);
    tools = tools.filter((t) => t !== tool);
    deleted.set(tool.id, tool);
    return [204];
  }
  if (method === 'PATCH' && !m[2]) {
    const name = (body.name ?? '').trim();
    if (!name) return no(422, 'A tool needs a name');
    if (tools.some((t) => t !== tool && t.name.toLowerCase() === name.toLowerCase())) return no(422, `There is a ${name} already`);
    tool.name = name;
    return [200, tool];
  }
  if (method === 'GET' && m[2] === 'history') return [200, history.get(tool.id) ?? []];
  if (method === 'POST' && m[2] === 'extend') {
    if (!tool.borrower) return no(409, `${tool.name} is not lent`);
    tool.due = later(tool.due, 7);
    happened(tool, event('extended', { due: tool.due }));
    return [200, tool];
  }
  if (method === 'POST' && m[2] === 'repair') {
    if (tool.borrower || tool.repair) return no(409, `${tool.name} is not here`);
    tool.repair = body.note.trim();
    happened(tool, event('repair', { note: tool.repair }));
    return [200, tool];
  }
  if (method === 'POST' && m[2] === 'repaired') {
    if (!tool.repair) return no(409, `${tool.name} was not in repair`);
    tool.repair = null;
    happened(tool, event('repaired'));
    return [200, tool];
  }
  if (method === 'POST' && m[2] === 'lend') {
    if (tool.repair) return no(409, `${tool.name} is in repair`);
    if (tool.borrower) return no(409, `${tool.name} is lent already`);
    Object.assign(tool, { borrower: body.borrower.trim(), due: body.due });
    happened(tool, event('lent', { borrower: tool.borrower, due: tool.due }));
    return [200, tool];
  }
  if (method === 'POST' && m[2] === 'return') {
    if (!tool.borrower) return no(409, `${tool.name} was not lent`);
    Object.assign(tool, { borrower: null, due: null, repair: null });
    happened(tool, event('returned'));
    return [200, tool];
  }
  return no(404, 'There is nothing here');
};

const [out, port = '4000'] = process.argv.slice(2);
http.createServer((q, r) => {
  const url = q.url.split('?')[0];
  if (url.startsWith('/api/')) {
    let text = '';
    q.on('data', (d) => (text += d)).on('end', () => {
      const [status, value] = api(q.method, url, text ? JSON.parse(text) : {});
      r.writeHead(status, { 'content-type': 'application/json' }).end(value === undefined ? undefined : JSON.stringify(value));
    });
    return;
  }
  const file = path.join(out, path.extname(url) ? url : '/index.html');
  fs.readFile(file, (e, b) => (e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(b)));
}).listen(+port, () => console.log(`http://localhost:${port}`));
