// Drives a page that runs in its server (tools/odd): that it is the same made
// from the HTML and from nothing, and that what is written is not lost when the
// network is slow, or goes away. check.sh runs it: node tools/live.mjs URL
import { chromium } from 'playwright';

const url = process.argv[2];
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

const good = Object.values(steps).every(Boolean) && problems.length === 0;
if (!good) console.log(steps, problems, lost);
console.log((good ? 'ok   ' : 'FAIL ') + 'tools/odd, a page that runs in its server, with a slow network and without one');
await browser.close();
process.exit(good ? 0 : 1);
