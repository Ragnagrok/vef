// Drives a page that runs in its server (tools/odd): that it is the same made
// from the HTML and from nothing, that what is written is not lost when the
// network is slow, or goes away, that the program has what it asks of the
// browser, and that it goes on in the server that has it when there are two.
// check.sh runs it: node tools/live.mjs URL ONE TWO
import { createServer, request } from 'node:http';
import { chromium } from 'playwright';

const [url, ...two] = process.argv.slice(2);
const browser = await chromium.launch();
const problems = [], steps = {};
const open = async (path = '', change) => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  if (change) await page.route('**/in/*', async (r) => (r.request().resourceType() === 'document' ? r.fulfill({ body: change(await (await r.fetch()).text()), contentType: 'text/html' }) : r.continue()));
  await page.addInitScript(() => { window.first = new Promise((done) => new MutationObserver((_, o) => { const n = document.querySelector('#vef form'); if (n) { o.disconnect(); done(n); } }).observe(document, { childList: true, subtree: true })); });
  await page.goto(url + path);
  await page.waitForFunction(() => document.querySelector('#ticks')?.textContent.includes('5'));
  return page;
};
const soon = async (page, holds) => {
  for (const end = Date.now() + 8000; Date.now() < end; await page.waitForTimeout(50)) if (await holds().catch(() => false)) return true;
  return false;
};
// every node as it is, with what the user sees in the fields
const nodes = (page) => page.evaluate(() => {
  const of = (n) => n.nodeType === 3 ? n.data : [n.nodeName, n.namespaceURI, [...n.attributes].filter((a) => a.name !== 'value').map((a) => a.name + '=' + a.value).sort(), n.value ?? null, [...n.childNodes].map(of)];
  return JSON.stringify(of(document.querySelector('#vef').firstChild));
});
const kept = (page) => page.evaluate(async () => document.contains(await window.first));

const adopted = await open(), made = await open('', (html) => html.replace(/data-vef-nodes="\d+"/, 'data-vef-nodes="1"'));
steps.same = (await nodes(adopted)) === (await nodes(made));
if (!steps.same) console.log(await nodes(adopted), '\n', await nodes(made));
steps.kept = (await kept(adopted)) && !(await kept(made));
const mended = await open('?mended=1');
steps.mended = !(await kept(mended)) && (await mended.locator('table > tr > td').innerText()) === 'cell';
await made.close();
await mended.close();

const page = adopted;
await page.locator('#long').press('x');
steps.keys = await soon(page, async () => (await page.innerText('#pressed')) === 'x');
await page.selectOption('#choice', 'c');
steps.choice = await soon(page, async () => (await page.innerText('#pressed')) === 'c');

// each way takes 150 ms: what is written goes on being what it was
const text = 'written faster than the network';
await page.route('**/_vef/*', async (r) => { await new Promise((d) => setTimeout(d, 150)); await r.continue(); });
let lost = 0;
for (let i = 1; i <= text.length; i++) {
  await page.locator('#field').press(text[i - 1] === ' ' ? 'Space' : text[i - 1]);
  await page.waitForTimeout(15);
  if ((await page.inputValue('#field')) !== text.slice(0, i)) lost++;
}
steps.written = lost === 0 && await soon(page, async () => (await page.innerText('#said')) === text);
await page.locator('#field').press('Enter');
steps.sent = await soon(page, async () => (await page.innerText('#sent')) === text && (await page.inputValue('#field')) === '' && (await page.title()) === 'Odd 1' && page.url().endsWith('/in/sent?n=1'));

// with no network for a while, and then again
await page.unroute('**/_vef/*');
await page.context().setOffline(true);
await page.locator('#field').pressSequentially('while away');
await page.waitForTimeout(1500);
await page.context().setOffline(false);
steps.back = await soon(page, async () => (await page.innerText('#said')) === 'while away') && (await page.inputValue('#field')) === 'while away';
await page.locator('#field').press('Enter');
steps.after = await soon(page, async () => (await page.locator('#sent li').count()) === 2);

await page.fill('#field', 'look');
await page.locator('#field').press('Enter');
steps.focus = await soon(page, () => page.evaluate(() => document.activeElement.id === 'long'));

// what the program asks the browser
const asks = async (page, name) => {
  const given = () => page.locator('#given li').allInnerTexts();
  const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
  steps[name + 'window'] = await soon(page, async () => (await page.innerText('#window')) === `${w} ${h}`);
  await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
  await page.keyboard.press('PageDown');
  steps[name + 'prevented'] = await soon(page, async () => (await page.innerText('#pressed')) === 'PageDown') && (await page.waitForTimeout(300), await page.evaluate(() => scrollY)) === 0;
  await page.keyboard.press('ArrowDown');
  steps[name + 'others'] = await soon(page, () => page.evaluate(() => scrollY > 0));
  const small = { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('señal') };
  const url = 'data:text/plain;base64,' + small.buffer.toString('base64');
  await page.setInputFiles('#files', [small, { name: 'b.txt', mimeType: '', buffer: Buffer.alloc(200000, 'b') }]);
  steps[name + 'files'] = await soon(page, async () => { const [a, b] = await given(); return a === `a.txt 6 señal ${url}` && (name || b.startsWith('b.txt 200000 no: cannot read b.txt: it is larger')); });
  const chooser = page.waitForEvent('filechooser');
  await page.click('#pick');
  await (await chooser).setFiles([{ ...small, name: 'c.txt' }]);
  steps[name + 'chosen'] = await soon(page, async () => (await given()).join() === `c.txt 6 señal ${url}`);
  // the colours of the canvas, as they are seen
  const colours = async () => page.evaluate(async (png) => {
    const i = new Image();
    i.src = 'data:image/png;base64,' + png;
    await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 20, height: 20 }).getContext('2d');
    c.drawImage(i, 0, 0);
    return [[5, 5], [15, 5], [5, 15], [15, 15]].map(([x, y]) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3).join(' ')).join();
  }, (await page.locator('#canvas').screenshot()).toString('base64'));
  steps[name + 'painted'] = await soon(page, async () => (await colours()) === '0 0 0,0 255 0,0 0 255,0 255 255');
  await page.click('#turn');
  steps[name + 'turned'] = await soon(page, async () => (await colours()) === '100 0 0,100 255 0,100 0 255,100 255 255');
  if (!steps[name + 'turned']) console.log(await colours(), await given());
};
await asks(page, '');

// two servers, and what gives each of them one request in turn
let turn = 0;
const between = createServer((q, r) => {
  const [host, port] = two[turn++ % 2].split(':');
  const to = request({ host, port, path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); r.flushHeaders(); a.pipe(r); });
  to.on('error', () => r.destroy());
  r.on('close', () => to.destroy());
  q.pipe(to);
}).listen(0, '127.0.0.1');
await new Promise((done) => between.on('listening', done));
const shared = await browser.newPage();
shared.on('pageerror', (e) => problems.push(e.message));
await shared.goto(`http://127.0.0.1:${between.address().port}/in/`);
await shared.waitForFunction(() => document.querySelector('#ticks')?.textContent.includes('5'));
await shared.locator('#field').pressSequentially('to either of them');
steps.either = await soon(shared, async () => (await shared.innerText('#said')) === 'to either of them');
await asks(shared, 'two: ');
// nobody can have a server ask something of an address of theirs
const id = await shared.evaluate(() => document.querySelector('script[src*="_vef"]') && performance.getEntriesByType('resource').map((e) => e.name).find((n) => /_vef\/[0-9a-f]+\./.test(n))?.match(/_vef\/([^?/]+)/)[1]);
const [owner, name, signed] = id.split('.');
const told = (id, to) => fetch(`http://${to}/in/_vef/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"from":0,"events":[]}' }).then((r) => r.status);
steps.signed = (await Promise.all([told(id, two[0]), told(id, two[1]), told([Buffer.from('http://127.0.0.1:1').toString('hex'), name, signed].join('.'), two[0])])).join() === '204,204,410';
between.closeAllConnections();
between.close();

const good = Object.values(steps).every(Boolean) && problems.length === 0;
if (!good) console.log(steps, problems, lost);
console.log((good ? 'ok   ' : 'FAIL ') + 'tools/odd, a page that runs in its server, with a slow network and without one, what it asks the browser, and between two servers');
await browser.close();
process.exit(good ? 0 : 1);
