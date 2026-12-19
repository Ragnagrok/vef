// node accept.mjs OUT PORT -> one line a check, and a JSON summary at the end
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, port] = process.argv.slice(2);
const B = `http://localhost:${port}`;
const server = new URL('./server.mjs', import.meta.url).pathname;
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const b = await chromium.launch();
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = 2500;
const eq = (a, e, what = '') => { if (JSON.stringify(a) !== JSON.stringify(e)) throw new Error(`${what} expected ${JSON.stringify(e)}, got ${JSON.stringify(a)}`); };
const until = async (f, what) => { let last; for (let i = 0; i < T / 50; i++) { try { last = await f(); if (last === true) return; } catch (e) { last = e.message.split('\n')[0]; } await sleep(50); } throw new Error(`${what}: ${JSON.stringify(last)}`); };
const same = (f, e, what) => until(async () => { const v = await f(); return JSON.stringify(v) === JSON.stringify(e) || v; }, `${what}, expected ${JSON.stringify(e)}`);

const check = async (name, at, f, before) => {
  const s = spawn('node', [server, out, port], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => s.stdout.once('data', r));
  const c = await b.newContext({ viewport: { width: 1000, height: 800 } });
  const page = await c.newPage(); page.setDefaultTimeout(T);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  let calls = []; page.on('request', (q) => { if (q.url().includes('/api/') && q.method() !== 'GET') calls.push(`${q.method()} ${new URL(q.url()).pathname}`); });
  try {
    if (before) await before(page);
    if (at !== null) await page.goto(B + at);
    await f(page, { calls, errors });
    if (errors.length) throw new Error('page error: ' + errors[0]);
    results.push([name, true]); console.log('ok  ', name);
  } catch (e) { const why = e.message.split('\n').slice(0, 2).join(' ').slice(0, 260); results.push([name, false, why]); console.log('FAIL', name, '--', why); }
  await c.close(); s.kill(); await new Promise((r) => s.once('exit', r));
};
const h1 = (p) => p.getByRole('heading', { level: 1 });
const ready = (p, t) => h1(p).filter({ hasText: t }).waitFor();
const names = (p) => p.locator('tbody tr').evaluateAll((rs) => rs.map((r) => r.querySelector('a')?.textContent.trim()));
const said = (p) => p.getByRole('status').allTextContents().then((ts) => ts.map((t) => t.trim()).filter(Boolean));
const path = (p) => new URL(p.url()).pathname + new URL(p.url()).search;
const text = (p) => p.locator('body').innerText();
const focused = (p) => p.evaluate(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || (e.labels?.[0]?.textContent) || e.textContent || '').trim(); });


const lend = (p, id, borrower, n) => p.request.post(`${B}/api/tools/${id}/lend`, { data: { borrower, due: day(n) } });
const bad2 = (p, label) => p.getByLabel(label).evaluate((e) => [e.getAttribute('aria-invalid'), (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((i) => document.getElementById(i)?.textContent.trim()).join(' ')]);
const btn = (p, name) => p.getByRole('button', { name, exact: true });
const has = (p, t) => until(async () => (await text(p)).includes(t) || 'no ' + t, t);
await check('kitchen: in the filter and in a new tool', '/new', async (p) => { await ready(p, 'Add a tool'); const o = () => p.getByRole('combobox', { name: 'Category' }).evaluate((e) => [...e.options].map((x) => x.textContent.trim())); eq(await o(), ['Hand tools', 'Power tools', 'Garden', 'Kitchen']); await p.getByLabel('Name').fill('Whisk'); await p.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Kitchen' }); await btn(p, 'Add').click(); await ready(p, 'Whisk'); await has(p, 'Kitchen'); await p.goto(B + '/?category=kitchen'); await same(() => names(p), ['Whisk'], 'names'); eq(await o(), ['All', 'Hand tools', 'Power tools', 'Garden', 'Kitchen']); });
await check('repair: sent, with its status and no forms', '/tools/1', async (p) => { await ready(p, 'Hammer'); await p.getByLabel('What is wrong').fill(' loose handle '); await btn(p, 'Send to repair').click(); await has(p, 'In repair: loose handle'); await btn(p, 'Back from repair').waitFor(); eq(await btn(p, 'Lend').count(), 0, 'lend'); eq(await btn(p, 'Send to repair').count(), 0, 'send'); eq(await btn(p, 'Return').count(), 0, 'return'); });
await check('repair: empty', '/tools/1', async (p, { calls }) => { await ready(p, 'Hammer'); await p.getByLabel('What is wrong').fill('  '); await btn(p, 'Send to repair').click(); await same(() => bad2(p, 'What is wrong'), ['true', 'Say what is wrong'], 'problem'); await same(() => focused(p), 'What is wrong', 'focus'); eq(calls, []); if ((await bad2(p, 'Borrower'))[0] === 'true') throw new Error('borrower said wrong'); });
await check('repair: each form has its own problems', '/tools/1', async (p) => { await ready(p, 'Hammer'); await btn(p, 'Lend').click(); await same(() => bad2(p, 'Borrower'), ['true', 'Say who borrows it'], 'borrower'); if ((await bad2(p, 'What is wrong'))[0] === 'true') throw new Error('the other form says it too'); });
await check('repair: in the list, and not available', '/?available=1', async (p) => { await same(() => names(p), ['Circular saw', 'handsaw'], 'names'); await p.getByLabel('Only available').uncheck(); await has(p, 'In repair: blunt'); }, async (p) => { await p.request.post(B + '/api/tools/1/repair', { data: { note: 'blunt' } }); });
await check('repair: back at once, and refused', '/tools/1', async (p) => { await ready(p, 'Hammer'); await p.route('**/repaired', async (r) => { await sleep(500); await r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"Not yet"}' }); }); const t0 = Date.now(); await btn(p, 'Back from repair').click(); await has(p, 'Available'); if (Date.now() - t0 > 450) throw new Error('it waited'); await p.getByRole('alert').filter({ hasText: 'Not yet' }).waitFor(); await has(p, 'In repair: blunt'); await p.unroute('**/repaired'); await btn(p, 'Back from repair').click(); await btn(p, 'Lend').waitFor(); }, async (p) => { await p.request.post(B + '/api/tools/1/repair', { data: { note: 'blunt' } }); });
await check('repair: refused, with what was written', '/tools/1', async (p) => { await ready(p, 'Hammer'); await lend(p, 1, 'Otro', 2); await p.getByLabel('What is wrong').fill('rusty'); await btn(p, 'Send to repair').click(); await p.getByRole('alert').filter({ hasText: 'Hammer is not here' }).waitFor(); eq(await p.getByLabel('What is wrong').inputValue(), 'rusty'); });
await check('rename: the field, its focus, and the new name everywhere', '/tools/1', async (p) => { await ready(p, 'Hammer'); await btn(p, 'Rename').click(); const f = p.getByLabel('New name'); await f.waitFor(); await same(() => focused(p), 'New name', 'focus'); eq(await f.inputValue(), 'Hammer'); await f.fill('Mallet'); await f.press('Enter'); await ready(p, 'Mallet'); await same(() => p.title(), 'Mallet', 'title'); eq(await p.getByLabel('New name').count(), 0, 'field'); await same(() => focused(p), 'Rename', 'focus after'); await p.getByRole('navigation').getByRole('link', { name: 'Tools' }).click(); await same(() => names(p), ['Circular saw', 'Drill', 'handsaw', 'Mallet', 'Rake'], 'names'); });
await check('rename: Escape and Cancel', '/tools/1', async (p, { calls }) => { await ready(p, 'Hammer'); for (const away of [() => p.getByLabel('New name').press('Escape'), () => btn(p, 'Cancel').click()]) { await btn(p, 'Rename').click(); await p.getByLabel('New name').fill('X'); await away(); await btn(p, 'Rename').waitFor(); await same(() => focused(p), 'Rename', 'focus'); eq(await p.getByLabel('New name').count(), 0, 'field'); } eq(calls, []); await btn(p, 'Rename').click(); eq(await p.getByLabel('New name').inputValue(), 'Hammer'); });
await check('rename: empty, and the same', '/tools/1', async (p, { calls }) => { await ready(p, 'Hammer'); await btn(p, 'Rename').click(); await p.getByLabel('New name').fill(' '); await btn(p, 'Save').click(); await same(() => bad2(p, 'New name'), ['true', 'Give it a name'], 'problem'); await p.getByLabel('New name').fill('Hammer'); await btn(p, 'Save').click(); await btn(p, 'Rename').waitFor(); eq(calls, []); });
await check('rename: refused', '/tools/1', async (p) => { await ready(p, 'Hammer'); await btn(p, 'Rename').click(); await p.getByLabel('New name').fill('drill'); await btn(p, 'Save').click(); await p.getByRole('alert').filter({ hasText: 'There is a drill already' }).waitFor(); eq(await p.getByLabel('New name').inputValue(), 'drill'); await ready(p, 'Hammer'); });
await check('people: who, how many and overdue, in order', '/people', async (p) => { await ready(p, 'People'); await same(() => p.title(), 'People', 'title'); await same(() => p.locator('tbody tr').evaluateAll((rs) => rs.map((r) => [...r.cells].map((c) => c.textContent.trim()))), [['Ana', '2', '0'], ['Bruno', '2', '2'], ['Zoe', '1', '0']], 'rows'); eq(await p.locator('nav a').allTextContents(), ['Tools', 'Add a tool', 'People']); eq(await p.locator('nav a[aria-current="page"]').allTextContents(), ['People']); await p.getByRole('link', { name: 'Bruno' }).click(); await ready(p, 'Tools'); await same(() => names(p), ['Circular saw', 'Rake'], 'names'); eq(await p.getByLabel('Search').inputValue(), 'Bruno'); }, async (p) => { await lend(p, 1, 'Zoe', 2); await lend(p, 4, 'ANA', 2); await lend(p, 5, 'bruno', -1); });
await check('people: nobody', '/people', async (p) => { await ready(p, 'People'); await same(() => said(p), ['Nobody has a tool'], 'status'); eq(await p.locator('table').count(), 0, 'table'); }, async (p) => { await p.request.post(B + '/api/tools/2/return'); await p.request.post(B + '/api/tools/3/return'); });
await check('people: a name that an address has to escape', '/people', async (p) => { await ready(p, 'People'); await p.getByRole('link', { name: 'Tom & Ann' }).click(); await same(() => names(p), ['Hammer'], 'names'); eq(await p.getByLabel('Search').inputValue(), 'Tom & Ann'); }, async (p) => { await lend(p, 1, 'Tom & Ann', 2); });
await check('overdue: the filter, the address and the link', '/', async (p) => { await ready(p, 'Tools'); await p.getByRole('link', { name: '1 overdue' }).waitFor(); await p.getByLabel('Search').fill('drill'); await same(() => names(p), ['Drill'], 'names'); await p.getByRole('link', { name: '1 overdue' }).click(); await same(() => names(p), ['Rake'], 'names'); await same(async () => path(p), '/?overdue=1', 'address'); eq(await p.getByLabel('Only overdue').isChecked(), true); await p.getByLabel('Only overdue').uncheck(); await same(async () => path(p), '/', 'address'); await same(() => names(p).then((n) => n.length), 5, 'rows'); });
await check('overdue: none, no link', '/', async (p) => { await same(() => names(p).then((n) => n.length), 5, 'rows'); if (/overdue/.test((await p.getByRole('link').allTextContents()).join())) throw new Error('a link'); }, async (p) => { await p.request.post(B + '/api/tools/2/return'); });
const del = async (p) => { await ready(p, 'Hammer'); await btn(p, 'Delete').click(); await btn(p, 'Delete it').click(); await ready(p, 'Tools'); await p.getByRole('status').filter({ hasText: 'Hammer was deleted' }).waitFor(); };
await check('undo: it comes back', '/tools/1', async (p) => { await del(p); await same(() => names(p).then((n) => n.length), 4, 'rows'); await btn(p, 'Undo').click(); await same(() => names(p), ['Circular saw', 'Drill', 'Hammer', 'handsaw', 'Rake'], 'names'); await same(() => btn(p, 'Undo').count(), 0, 'button'); await same(() => said(p), ['5 tools'], 'status'); await p.getByRole('link', { name: 'Hammer' }).click(); await ready(p, 'Hammer'); });
await check('undo: gone on another page', '/tools/1', async (p) => { await del(p); await p.getByRole('link', { name: 'Drill' }).click(); await ready(p, 'Drill'); await p.getByRole('navigation').getByRole('link', { name: 'Tools' }).click(); await ready(p, 'Tools'); eq(await btn(p, 'Undo').count(), 0, 'button'); });
await check('undo: searching does not take it away', '/tools/1', async (p) => { await del(p); await p.getByLabel('Search').fill('dr'); await same(() => names(p), ['Drill'], 'names'); eq(await btn(p, 'Undo').count(), 1, 'button'); });
await check('undo: refused', '/tools/1', async (p) => { await del(p); await p.route('**/restore', (r) => r.abort()); await btn(p, 'Undo').click(); await p.getByRole('alert').filter({ hasText: 'The server does not answer' }).waitFor(); eq((await names(p)).length, 4); });
await check('phone: nothing wider than the screen', '/', async (p) => { await p.setViewportSize({ width: 360, height: 700 }); for (const a of ['/', '/tools/1', '/people']) { await p.goto(B + a); await h1(p).waitFor(); await sleep(200); const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 360) throw new Error(`${a} is ${w} wide`); } });
await b.close();
const bad = results.filter((r) => !r[1]);
console.log(JSON.stringify({ ok: results.length - bad.length, of: results.length, failed: bad.map((r) => r[0]) }));
