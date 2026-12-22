// node new3.mjs OUT PORT: what SPEC-3 (pages, extending, history) asks, one line a check and a JSON summary at the end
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
const btn = (p, name) => p.getByRole('button', { name, exact: true });
const has = (p, t) => until(async () => (await text(p)).includes(t) || 'no ' + t, t);
const lacks = async (p, t) => { await sleep(300); if ((await text(p)).includes(t)) throw new Error('it says ' + t); };
const more = async (p) => { for (let i = 1; i <= 7; i++) await p.request.post(`${B}/api/tools`, { data: { name: `Tool 0${i}`, category: 'hand' } }); };
const first = ['Circular saw', 'Drill', 'Hammer', 'handsaw', 'Rake', 'Tool 01', 'Tool 02', 'Tool 03', 'Tool 04', 'Tool 05'];
const events = (p) => p.getByRole('listitem').allTextContents().then((ts) => ts.map((t) => t.trim().replace(/\s+/g, ' ')).filter((t) => /^\d{4}-\d\d-\d\d: /.test(t)));
await check('pages: ten a page, the text and the buttons', '/', async (p) => {
  await same(() => names(p), first, 'names'); await has(p, 'Page 1 of 2'); await same(() => said(p), ['12 tools'], 'status');
  eq(await btn(p, 'Previous page').isDisabled(), true, 'previous disabled'); const h = await p.evaluate(() => history.length);
  await btn(p, 'Next page').click(); await same(() => names(p), ['Tool 06', 'Tool 07'], 'names'); await same(async () => path(p), '/?page=2', 'address');
  await has(p, 'Page 2 of 2'); eq(await btn(p, 'Next page').isDisabled(), true, 'next disabled'); await same(() => said(p), ['12 tools'], 'status');
  await btn(p, 'Previous page').click(); await same(() => names(p), first, 'names'); await same(async () => path(p), '/', 'address');
  eq(await p.evaluate(() => history.length), h, 'entries of history');
}, more);
await check('pages: from the address, and past the last', '/?page=2', async (p) => { await same(() => names(p), ['Tool 06', 'Tool 07'], 'names'); await p.goto(B + '/?page=7'); await same(() => names(p), ['Tool 06', 'Tool 07'], 'names past the last'); await has(p, 'Page 2 of 2'); }, more);
await check('pages: a search goes back to the first', '/?page=2', async (p) => { await same(() => names(p), ['Tool 06', 'Tool 07'], 'names'); await p.getByLabel('Search').fill('tool'); await same(() => names(p), ['Tool 01', 'Tool 02', 'Tool 03', 'Tool 04', 'Tool 05', 'Tool 06', 'Tool 07'], 'names'); await same(async () => path(p).includes('page='), false, 'page in the address'); await lacks(p, 'Page 1 of'); eq(await btn(p, 'Next page').count(), 0, 'buttons'); }, more);
await check('pages: an order goes back to the first', '/?page=2', async (p) => { await same(() => names(p), ['Tool 06', 'Tool 07'], 'names'); await p.getByRole('button', { name: 'Name' }).click(); await same(() => names(p), ['Tool 07', 'Tool 06', 'Tool 05', 'Tool 04', 'Tool 03', 'Tool 02', 'Tool 01', 'Rake', 'handsaw', 'Hammer'], 'names'); await same(async () => path(p).includes('page='), false, 'page in the address'); await has(p, 'Page 1 of 2'); }, more);
await check('pages: a filter goes back to the first', '/?page=2', async (p) => { await same(() => names(p), ['Tool 06', 'Tool 07'], 'names'); await p.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Hand tools' }); await same(() => names(p), ['Hammer', 'handsaw', 'Tool 01', 'Tool 02', 'Tool 03', 'Tool 04', 'Tool 05', 'Tool 06', 'Tool 07'], 'names'); await same(async () => path(p).includes('page='), false, 'page in the address'); }, more);
await check('pages: with ten or fewer, none', '/', async (p) => { await same(() => names(p).then((n) => n.length), 5, 'rows'); await lacks(p, 'Page 1'); eq(await btn(p, 'Previous page').count(), 0, 'previous'); eq(await btn(p, 'Next page').count(), 0, 'next'); });
await check('extend: a week later, at once', '/tools/3', async (p) => {
  await ready(p, 'Drill'); await p.route('**/extend', async (r) => { await sleep(500); await r.continue(); });
  const t0 = Date.now(); await btn(p, 'Extend a week').click(); await has(p, `Lent to Ana until ${day(12)}`); if (Date.now() - t0 > 450) throw new Error('it waited');
  await sleep(700); await has(p, `Lent to Ana until ${day(12)}`); await p.reload(); await ready(p, 'Drill'); await has(p, `Lent to Ana until ${day(12)}`);
});
await check('extend: refused, it goes back', '/tools/3', async (p) => { await ready(p, 'Drill'); await p.route('**/extend', async (r) => { await sleep(300); await r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"Not this time"}' }); }); await btn(p, 'Extend a week').click(); await p.getByRole('alert').filter({ hasText: 'Not this time' }).waitFor(); await has(p, `Lent to Ana until ${day(5)}`); });
await check('extend: an overdue tool, from its date', '/tools/2', async (p) => { await ready(p, 'Rake'); await btn(p, 'Extend a week').click(); await has(p, `Lent to Bruno until ${day(4)}`); }, async (p) => {});
await check('extend: still overdue after a week', '/tools/4', async (p) => { await ready(p, 'handsaw'); await btn(p, 'Extend a week').click(); await has(p, `Overdue: Ana, since ${day(-13)}`); }, async (p) => { await lend(p, 4, 'Ana', -20); });
await check('extend: not for an available tool', '/tools/1', async (p) => { await ready(p, 'Hammer'); await btn(p, 'Lend').waitFor(); eq(await btn(p, 'Extend a week').count(), 0, 'button'); });
await check('history: what happened, newest first', '/tools/2', async (p) => { await ready(p, 'Rake'); await p.getByRole('heading', { level: 2, name: 'History' }).waitFor(); await same(() => events(p), [`${day(-10)}: lent to Bruno until ${day(-3)}`], 'events'); });
await check('history: nothing yet', '/tools/1', async (p) => { await ready(p, 'Hammer'); await p.getByRole('heading', { level: 2, name: 'History' }).waitFor(); await has(p, 'Nothing yet'); eq((await events(p)).length, 0, 'events'); });
await check('history: loaded again after each thing', '/tools/3', async (p) => {
  await ready(p, 'Drill'); await same(() => events(p), [`${day(-2)}: lent to Ana until ${day(5)}`], 'events');
  await btn(p, 'Extend a week').click(); await same(() => events(p).then((e) => e[0]), `${day(0)}: extended to ${day(12)}`, 'extended');
  await btn(p, 'Return').click(); await same(() => events(p).then((e) => e[0]), `${day(0)}: returned`, 'returned');
  await p.getByLabel('What is wrong').fill('loose handle'); await btn(p, 'Send to repair').click(); await same(() => events(p).then((e) => e[0]), `${day(0)}: sent to repair: loose handle`, 'repair');
  await btn(p, 'Back from repair').click(); await same(() => events(p).then((e) => e[0]), `${day(0)}: back from repair`, 'repaired');
  await p.getByLabel('Borrower').fill('Zoe'); await p.getByLabel('Due date').fill(day(3)); await btn(p, 'Lend').click();
  await same(() => events(p), [`${day(0)}: lent to Zoe until ${day(3)}`, `${day(0)}: back from repair`, `${day(0)}: sent to repair: loose handle`, `${day(0)}: returned`, `${day(0)}: extended to ${day(12)}`, `${day(-2)}: lent to Ana until ${day(5)}`], 'events');
});
await check('history: when it cannot be loaded', '/tools/1', async (p) => { await ready(p, 'Hammer'); await has(p, 'The history could not be loaded'); await p.getByLabel('Borrower').fill('Bo'); await p.getByLabel('Due date').fill(day(2)); await btn(p, 'Lend').click(); await has(p, `Lent to Bo until ${day(2)}`); }, async (p) => { await p.route('**/history', (r) => r.abort()); });
await check('phone: nothing wider than the screen', '/', async (p) => { await p.setViewportSize({ width: 360, height: 700 }); for (const a of ['/', '/tools/3']) { await p.goto(B + a); await h1(p).waitFor(); await sleep(200); const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 360) throw new Error(`${a} is ${w} wide`); } }, more);
await b.close();
const bad = results.filter((r) => !r[1]);
console.log(JSON.stringify({ ok: results.length - bad.length, of: results.length, failed: bad.map((r) => r[0]) }));
