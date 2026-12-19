// Drives apps/shop, three pages as those of a real program, in a browser:
// node tools/shop.mjs URL says whether each thing works; with --measure, how
// long each takes on a phone's network (150 ms, 1.6 Mb/s) and processor.
import { chromium } from 'playwright';

const [url, measure] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const problems = [], steps = {}, times = {};
let page;
const open = async (path, slow = !!measure) => {
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.bytes = 0;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  cdp.on('Network.dataReceived', (e) => { page.bytes += e.encodedDataLength; });
  page.net = (on) => cdp.send('Network.emulateNetworkConditions', { offline: !on, latency: slow ? 150 : 0, downloadThroughput: slow ? 200e3 : -1, uploadThroughput: slow ? 94e3 : -1 });
  await page.net(true);
  if (slow) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  page.began = Date.now();
  await page.goto(url + path, { waitUntil: 'commit' });
  return page;
};
const soon = async (page, holds, arg, ms = 12000) => page.waitForFunction(holds, arg, { timeout: ms, polling: 10 }).then(() => true, () => false);
// how long until the page is as it should be
const step = async (name, page, act, holds, arg) => {
  const t = Date.now();
  await act();
  steps[name] = await soon(page, holds, arg);
  times[name] = Date.now() - t;
};
process.on('uncaughtException', async (e) => {
  console.log('FAIL apps/shop:', e.message.split('\n')[0], JSON.stringify(steps), '\n' + (await page.innerText('body')).slice(0, 600), page.url(), problems);
  process.exit(1);
});
const rows = (n) => document.querySelectorAll('tbody tr').length === n;
const says = ([css, text]) => [...document.querySelectorAll(css)].some((e) => e.textContent.includes(text));

// --- orders ---
page = await open('/');
steps['orders seen'] = await soon(page, rows, 20);
times['orders seen'] = Date.now() - page.began;
// the first search that is answered: it is written again until then
for (let i = 0; i < 200; i++) { await page.getByLabel('Search').fill(i % 2 ? '77' : '7777'); if (await soon(page, (n) => location.search === '?q=' + n, i % 2 ? 77 : 7777, 100)) break; }
steps['orders work'] = await soon(page, () => location.search !== '');
times['orders work'] = Date.now() - page.began;
times['orders KB'] = Math.round(page.bytes / 1024);
await page.getByLabel('Search').fill('');
await soon(page, says, ['[role=status]', '10000 orders']);
await step('search, at 8 keys a second', page, () => page.getByLabel('Search').pressSequentially('salta', { delay: 125 }), says, ['[role=status]', '1667 orders']);
steps['nothing lost'] = (await page.getByLabel('Search').inputValue()) === 'salta';
await step('the next page', page, () => page.getByRole('button', { name: 'After' }).click(), says, ['span', 'Page 2 of']);
await step('a status', page, () => page.getByLabel('Status', { exact: true }).selectOption('Paid'), () => [...document.querySelectorAll('tbody select')].every((s) => s.value === 'Paid') && document.querySelectorAll('tbody tr').length > 0);
steps['its address'] = await soon(page, () => location.search.includes('q=salta') && location.search.includes('status=Paid'));

// --- what another changes ---
const other = await open('/', false);
await soon(other, rows, 20);
const mine = await open('/', false);
await soon(mine, rows, 20);
await mine.waitForTimeout(measure ? 3000 : 1000);
await step('seen by another', other, () => mine.locator('tbody select').first().selectOption('Returned'), () => document.querySelector('tbody select').value === 'Returned');
await other.close();
await mine.close();

// --- the form ---
page = await open('/signup');
await page.getByLabel('Name').waitFor();
await page.waitForTimeout(measure ? 8000 : 1000);
await step('a problem, on leaving the field', page, async () => { await page.getByLabel('Email').fill('ana'); await page.getByLabel('Email').blur(); }, says, ['.wrong', 'An address has an @']);
await page.getByLabel('Password').pressSequentially('a');
await page.getByLabel('Password').blur();
await soon(page, says, ['.wrong', '7 characters more']);
await step('a problem, at each key', page, () => page.getByLabel('Password').press('b'), says, ['.wrong', '6 characters more']);
await step('what only the server knows', page, async () => { await page.getByLabel('Name').fill('bruno'); await page.getByLabel('Name').blur(); }, says, ['.wrong', 'bruno is taken']);
await step('the regions of a country', page, () => page.getByLabel('Country').selectOption('Uruguay'), () => document.querySelectorAll('#region option').length === 4);
await step('sent with problems, the focus', page, () => page.getByRole('button', { name: 'Sign up' }).click(), () => document.activeElement.id === 'name');
const text = 'Greta, written fast';
await page.getByLabel('Name').fill('');
await page.getByLabel('Name').pressSequentially(text, { delay: 20 });
await page.waitForTimeout(600);
steps['nothing lost in the form'] = (await page.getByLabel('Name').inputValue()) === text;
await page.getByLabel('Email').fill('greta@example.com');
await page.getByLabel('Password').fill('long enough');
await page.getByLabel('Region').selectOption('Rocha');
await step('signed up', page, () => page.getByRole('button', { name: 'Sign up' }).click(), says, ['[role=status]', 'Welcome, Greta']);

// --- the board ---
page = await open('/board');
await soon(page, () => document.querySelectorAll('.card').length === 9);
await page.waitForTimeout(measure ? 8000 : 1000);
const centre = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const card = page.getByText('Paint the window'), done = page.getByRole('region', { name: 'Done' });
await page.mouse.move(...(await centre(card)));
await page.mouse.down();
await page.mouse.move(...(await centre(card)).map((x) => x + 8), { steps: 3 });
await step('the column under the card', page, async () => { const [x, y] = await centre(done); await page.mouse.move(x, y + 120, { steps: 12 }); }, () => document.querySelector('[aria-label=Done]').classList.contains('over'));
await step('a card dropped', page, () => page.mouse.up(), () => document.querySelector('[aria-label=Done]').textContent.includes('Paint the window') && !document.querySelector('.over, .dragged'));

// --- with no network for a while ---
if (!measure) {
  page = await open('/signup');
  await page.waitForTimeout(1000);
  await page.net(false);
  await page.getByLabel('Password').pressSequentially('abc');
  await page.getByLabel('Password').blur();
  await page.waitForTimeout(2500);
  await page.net(true);
  steps['back after no network'] = await soon(page, says, ['.wrong', '5 characters more']);
}
await browser.close();
if (measure) for (const [k, v] of Object.entries(times)) console.log(`${k}: ${v}`);
const bad = Object.keys(steps).filter((k) => !steps[k]);
if (bad.length || problems.length) { console.log('FAIL apps/shop:', bad.join('; '), problems.join('\n')); process.exit(1); }
console.log(`ok   apps/shop, ${Object.keys(steps).length} steps`);
