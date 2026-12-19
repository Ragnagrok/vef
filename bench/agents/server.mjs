// node server.mjs OUT [PORT]: the built page in OUT, and the API of SPEC.md.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let tools = [
  { id: 1, name: 'Hammer', category: 'hand', borrower: null, due: null },
  { id: 2, name: 'Rake', category: 'garden', borrower: 'Bruno', due: day(-3) },
  { id: 3, name: 'Drill', category: 'power', borrower: 'Ana', due: day(5) },
  { id: 4, name: 'handsaw', category: 'hand', borrower: null, due: null },
  { id: 5, name: 'Circular saw', category: 'power', borrower: null, due: null },
];
let next = 6;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.json': 'application/json' };

const api = (method, url, body) => {
  const no = (status, error) => [status, { error }];
  if (url === '/api/tools' && method === 'GET') return [200, tools];
  if (url === '/api/tools' && method === 'POST') {
    const name = (body.name ?? '').trim();
    if (!name) return no(422, 'A tool needs a name');
    if (tools.some((t) => t.name.toLowerCase() === name.toLowerCase())) return no(422, `There is a ${name} already`);
    const tool = { id: next++, name, category: body.category, borrower: null, due: null };
    tools.push(tool);
    return [201, tool];
  }
  const m = /^\/api\/tools\/(\d+)(?:\/(\w+))?$/.exec(url);
  const tool = m && tools.find((t) => t.id === +m[1]);
  if (!tool) return no(404, 'There is no such tool');
  if (method === 'DELETE' && !m[2]) {
    if (tool.borrower) return no(409, `${tool.name} is lent to ${tool.borrower}`);
    tools = tools.filter((t) => t !== tool);
    return [204];
  }
  if (method === 'POST' && m[2] === 'lend') {
    if (tool.borrower) return no(409, `${tool.name} is lent already`);
    Object.assign(tool, { borrower: body.borrower.trim(), due: body.due });
    return [200, tool];
  }
  if (method === 'POST' && m[2] === 'return') {
    if (!tool.borrower) return no(409, `${tool.name} was not lent`);
    Object.assign(tool, { borrower: null, due: null });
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
