// What SPEC.md says, tried in a browser on a page built in OUT, each thing on a
// server of its own: node bench/agents/judge.mjs OUT PORT. The agents do not
// see it.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
const [out, port] = process.argv.slice(2);
const B = `http://localhost:${port}`;
const server = new URL('server.mjs', import.meta.url).pathname;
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

await check('list: rows sorted by name, with category and status', '/', async (p) => {
  await ready(p, 'Tools'); await same(() => names(p), ['Circular saw', 'Drill', 'Hammer', 'handsaw', 'Rake'], 'names');
  const t = (await p.locator('tbody').innerText()).replace(/\s+/g, ' ');
  for (const x of [`Lent to Ana until ${day(5)}`, `Overdue: Bruno, since ${day(-3)}`, 'Available', 'Hand tools', 'Power tools', 'Garden']) if (!t.includes(x)) throw new Error(`no "${x}" in ${t}`);
  eq(await p.title(), 'Tools');
});
await check('list: how many, in a status', '/', async (p) => { await same(() => said(p), ['5 tools'], 'status'); await p.getByLabel('Search').fill('drill'); await same(() => said(p), ['1 tool'], 'status'); await p.getByLabel('Search').fill('zzz'); await same(() => said(p), ['No tools match'], 'status'); });
await check('list: search by borrower, any case, spaces at the ends', '/', async (p) => { await ready(p, 'Tools'); await p.getByLabel('Search').fill('  BRUNO '); await same(() => names(p), ['Rake'], 'names'); });
await check('list: filters go to the address, without history', '/', async (p) => {
  await ready(p, 'Tools'); const n = await p.evaluate(() => history.length);
  await p.getByLabel('Search').pressSequentially('saw'); await p.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Hand tools' }); await p.getByLabel('Only available').check();
  await same(() => names(p), ['handsaw'], 'names'); await same(() => Object.fromEntries(new URL(p.url()).searchParams), { q: 'saw', category: 'hand', available: '1' }, 'address'); eq(await p.evaluate(() => history.length), n, 'history');
  await p.getByLabel('Search').fill(''); await p.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'All' }); await p.getByLabel('Only available').uncheck(); await same(async () => path(p), '/', 'address');
});
await check('list: the address gives the filters', '/?q=a&category=power&available=1', async (p) => { await same(() => names(p), ['Circular saw'], 'names'); eq(await p.getByLabel('Search').inputValue(), 'a'); eq(await p.getByLabel('Only available').isChecked(), true); eq(await p.getByRole('combobox', { name: 'Category' }).evaluate((e) => e.selectedOptions[0].textContent.trim()), 'Power tools'); });
await check('list: typing fast loses nothing', '/', async (p) => { await ready(p, 'Tools'); await p.getByLabel('Search').pressSequentially('circular saw', { delay: 5 }); await same(() => p.getByLabel('Search').inputValue(), 'circular saw', 'field'); await same(() => names(p), ['Circular saw'], 'names'); });
await check('list: sort by each header, and aria-sort', '/', async (p) => {
  await ready(p, 'Tools'); const sorts = () => p.locator('th').evaluateAll((ts) => ts.map((t) => t.getAttribute('aria-sort')));
  await same(sorts, ['ascending', null, null], 'aria-sort'); await p.getByRole('button', { name: 'Name' }).click(); await same(() => names(p), ['Rake', 'handsaw', 'Hammer', 'Drill', 'Circular saw'], 'names'); eq(await sorts(), ['descending', null, null]);
  await p.getByRole('button', { name: 'Category' }).click(); await same(sorts, [null, 'ascending', null], 'aria-sort');
  const n = await names(p); const groups = [['Hammer', 'handsaw'], ['Circular saw', 'Drill'], ['Rake']]; for (const g of groups) { const i = g.map((x) => n.indexOf(x)); if (i.some((v, k) => k && v !== i[k - 1] + 1)) throw new Error(`within a category not by name: ${n}`); }
});
await check('loading: a status, then the list', '/', async (p) => { await same(() => said(p), ['Loading…'], 'status'); await same(() => names(p).then((n) => n.length), 5, 'rows'); }, (p) => p.route('**/api/tools', async (r) => { await sleep(700); await r.continue(); }));
await check('loading: fails, and is tried again', '/', async (p) => { await p.getByRole('alert').filter({ hasText: 'The tools could not be loaded' }).waitFor(); await p.unroute('**/api/tools'); await p.getByRole('button', { name: 'Try again' }).click(); await same(() => names(p).then((n) => n.length), 5, 'rows'); }, (p) => p.route('**/api/tools', (r) => r.fulfill({ status: 500, body: '{"error":"no"}' })));
await check('loading: with no answer at all', '/', async (p) => { await p.getByRole('alert').filter({ hasText: 'The tools could not be loaded' }).waitFor(); }, (p) => p.route('**/api/tools', (r) => r.abort()));
await check('links: without loading again, back, aria-current', '/', async (p) => {
  await ready(p, 'Tools'); await p.evaluate(() => (window.kept = 1)); await p.getByRole('link', { name: 'Drill' }).click(); await ready(p, 'Drill'); eq(path(p), '/tools/3'); await same(() => p.title(), 'Drill', 'title');
  await p.getByRole('navigation').getByRole('link', { name: 'Add a tool' }).click(); await ready(p, 'Add a tool'); eq(await p.locator('nav a[aria-current="page"]').allTextContents(), ['Add a tool']); await p.goBack(); await ready(p, 'Drill'); await p.goBack(); await ready(p, 'Tools'); eq(await p.evaluate(() => window.kept), 1, 'kept'); eq(await p.locator('nav a[aria-current="page"]').allTextContents(), ['Tools']);
});
await check('a tool loaded at its address', '/tools/2', async (p) => { await ready(p, 'Rake'); const t = await text(p); for (const x of ['Garden', `Overdue: Bruno, since ${day(-3)}`]) if (!t.includes(x)) throw new Error(`no ${x}`); });
for (const a of ['/tools/99', '/tools/abc', '/nothing/here']) await check(`not found: ${a}`, a, async (p) => { await ready(p, 'Not found'); await same(() => p.title(), 'Not found', 'title'); });
const problem = async (p, label) => { const f = p.getByLabel(label); return [await f.getAttribute('aria-invalid'), await f.evaluate((e) => (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((i) => document.getElementById(i)?.textContent.trim()).join(' '))]; };
await check('lend: both problems at once, and the focus', '/tools/1', async (p, { calls }) => {
  await ready(p, 'Hammer'); await p.getByLabel('Borrower').fill('   '); await p.getByRole('button', { name: 'Lend' }).click();
  await same(() => problem(p, 'Borrower'), ['true', 'Say who borrows it'], 'borrower'); await same(() => problem(p, 'Due date'), ['true', 'Say when it is due'], 'due'); await same(() => focused(p), 'Borrower', 'focus'); eq(calls, []);
});
await check('lend: a date in the past', '/tools/1', async (p, { calls }) => { await ready(p, 'Hammer'); await p.getByLabel('Borrower').fill('Eva'); await p.getByLabel('Due date').fill(day(-1)); await p.getByRole('button', { name: 'Lend' }).click(); await same(() => problem(p, 'Due date'), ['true', 'The date is in the past'], 'due'); await same(() => focused(p), 'Due date', 'focus'); if ((await problem(p, 'Borrower'))[0] === 'true') throw new Error('borrower said wrong'); eq(calls, []); });
await check('lend: today is good, and the status changes', '/tools/1', async (p) => { await ready(p, 'Hammer'); await p.getByLabel('Borrower').fill('Eva'); await p.getByLabel('Due date').fill(day(0)); await p.getByLabel('Borrower').press('Enter'); await until(async () => (await text(p)).includes(`Lent to Eva until ${day(0)}`), 'status'); await p.getByRole('button', { name: 'Return' }).waitFor(); });
await check('lend: refused, with what was written still there', '/tools/1', async (p) => {
  await ready(p, 'Hammer'); await p.request.post(B + '/api/tools/1/lend', { data: { borrower: 'Otro', due: day(2) } }); await p.getByLabel('Borrower').fill('Eva'); await p.getByLabel('Due date').fill(day(3)); await p.getByRole('button', { name: 'Lend' }).click();
  await p.getByRole('alert').filter({ hasText: 'Hammer is lent already' }).waitFor(); eq(await p.getByLabel('Borrower').inputValue(), 'Eva'); eq(await p.getByLabel('Due date').inputValue(), day(3));
});
await check('lend: no answer, then the alert goes away', '/tools/1', async (p) => { await ready(p, 'Hammer'); await p.route('**/lend', (r) => r.abort()); await p.getByLabel('Borrower').fill('Eva'); await p.getByLabel('Due date').fill(day(3)); await p.getByRole('button', { name: 'Lend' }).click(); await p.getByRole('alert').filter({ hasText: 'The server does not answer' }).waitFor(); await p.unroute('**/lend'); await p.getByRole('button', { name: 'Lend' }).click(); await until(async () => (await text(p)).includes(`Lent to Eva until ${day(3)}`), 'status'); eq(await p.getByRole('alert').count(), 0, 'alerts'); });
await check('lend: a 500 with no error in it', '/tools/1', async (p) => { await ready(p, 'Hammer'); await p.route('**/lend', (r) => r.fulfill({ status: 500, body: 'oops' })); await p.getByLabel('Borrower').fill('Eva'); await p.getByLabel('Due date').fill(day(3)); await p.getByRole('button', { name: 'Lend' }).click(); await p.getByRole('alert').filter({ hasText: 'The server does not answer' }).waitFor(); });
await check('lend: cannot be sent twice', '/tools/1', async (p, { calls }) => { await ready(p, 'Hammer'); await p.route('**/lend', async (r) => { await sleep(600); await r.continue(); }); await p.getByLabel('Borrower').fill('Eva'); await p.getByLabel('Due date').fill(day(3)); const l = p.getByRole('button', { name: 'Lend' }); await l.click(); await until(() => l.isDisabled(), 'disabled'); await p.getByLabel('Borrower').press('Enter').catch(() => {}); await sleep(900); eq(calls, ['POST /api/tools/1/lend']); });
await check('return: at once', '/tools/3', async (p) => { await ready(p, 'Drill'); await p.route('**/return', async (r) => { await sleep(1200); await r.continue(); }); const t0 = Date.now(); await p.getByRole('button', { name: 'Return' }).click(); await until(async () => (await text(p)).includes('Available'), 'status'); if (Date.now() - t0 > 900) throw new Error('it waited for the server'); await sleep(1300); if (!(await text(p)).includes('Available')) throw new Error('not after'); });
await check('return: refused, it goes back', '/tools/3', async (p) => { await ready(p, 'Drill'); await p.route('**/return', async (r) => { await sleep(300); await r.fulfill({ status: 409, contentType: 'application/json', body: '{"error":"Not today"}' }); }); await p.getByRole('button', { name: 'Return' }).click(); await until(async () => (await text(p)).includes('Available'), 'at once'); await p.getByRole('alert').filter({ hasText: 'Not today' }).waitFor(); if (!(await text(p)).includes(`Lent to Ana until ${day(5)}`)) throw new Error('it did not go back'); });
await check('delete: the dialog, its focus, Escape and Cancel', '/tools/1', async (p) => {
  await ready(p, 'Hammer'); const d = p.getByRole('dialog', { name: 'Delete Hammer?' }); const del = p.getByRole('button', { name: 'Delete', exact: true }); await del.click(); await d.waitFor(); await same(() => focused(p), 'Cancel', 'focus'); await p.keyboard.press('Escape'); await d.waitFor({ state: 'hidden' }); await same(() => focused(p), 'Delete', 'focus after Escape');
  await del.click(); await d.waitFor(); await d.getByRole('button', { name: 'Cancel' }).click(); await d.waitFor({ state: 'hidden' }); await same(() => focused(p), 'Delete', 'focus after Cancel');
});
await check('delete: goes to the list without it', '/tools/1', async (p) => { await ready(p, 'Hammer'); await p.getByRole('button', { name: 'Delete', exact: true }).click(); await p.getByRole('button', { name: 'Delete it' }).click(); await ready(p, 'Tools'); eq(path(p), '/'); await same(() => names(p), ['Circular saw', 'Drill', 'handsaw', 'Rake'], 'names'); });
await check('delete: refused, and said', '/tools/3', async (p) => { await ready(p, 'Drill'); await p.getByRole('button', { name: 'Delete', exact: true }).click(); await p.getByRole('button', { name: 'Delete it' }).click(); await p.getByRole('alert').filter({ hasText: 'Drill is lent to Ana' }).waitFor(); eq(path(p), '/tools/3'); });
await check('new: an empty name', '/new', async (p, { calls }) => { await ready(p, 'Add a tool'); await same(() => p.title(), 'Add a tool', 'title'); await p.getByRole('button', { name: 'Add', exact: true }).click(); await same(() => problem(p, 'Name'), ['true', 'Give it a name'], 'name'); await same(() => focused(p), 'Name', 'focus'); eq(calls, []); });
await check('new: added, and to its page', '/new', async (p) => { await ready(p, 'Add a tool'); await p.getByLabel('Name').fill('Wrench'); await p.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Power tools' }); await p.getByRole('button', { name: 'Add', exact: true }).click(); await ready(p, 'Wrench'); eq(path(p), '/tools/6'); if (!(await text(p)).includes('Power tools')) throw new Error('category'); await p.getByRole('navigation').getByRole('link', { name: 'Tools' }).click(); await same(() => names(p).then((n) => n.includes('Wrench')), true, 'in the list'); });
await check('new: the first category is Hand tools, and it is what is sent', '/new', async (p) => { await ready(p, 'Add a tool'); await p.getByLabel('Name').fill('Chisel'); await p.getByRole('button', { name: 'Add', exact: true }).click(); await ready(p, 'Chisel'); if (!(await text(p)).includes('Hand tools')) throw new Error('category'); });
await check('new: taken, with what was written still there', '/new', async (p) => { await ready(p, 'Add a tool'); await p.getByLabel('Name').fill('drill'); await p.getByRole('button', { name: 'Add', exact: true }).click(); await p.getByRole('alert').filter({ hasText: 'There is a drill already' }).waitFor(); eq(await p.getByLabel('Name').inputValue(), 'drill'); });
await check('phone: nothing wider than the screen', '/', async (p) => { await p.setViewportSize({ width: 360, height: 700 }); for (const a of ['/', '/tools/1', '/new']) { await p.goto(B + a); await h1(p).waitFor(); await sleep(200); const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 360) throw new Error(`${a} is ${w} wide`); } });
await b.close();
const bad = results.filter((r) => !r[1]);
console.log(JSON.stringify({ ok: results.length - bad.length, of: results.length, failed: bad.map((r) => r[0]) }));
