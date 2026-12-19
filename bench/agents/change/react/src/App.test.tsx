import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';

const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
type T = { id: number; name: string; category: string; borrower: string | null; due: string | null };
let tools: T[];
let handler: (m: string, u: string, b: any) => [number, unknown] | 'fail' | undefined;
const calls: string[] = [];

beforeEach(() => {
  tools = [
    { id: 1, name: 'Hammer', category: 'hand', borrower: null, due: null },
    { id: 2, name: 'Rake', category: 'garden', borrower: 'Bruno', due: day(-3) },
    { id: 3, name: 'Drill', category: 'power', borrower: 'Ana', due: day(5) },
    { id: 4, name: 'handsaw', category: 'hand', borrower: null, due: null },
  ];
  handler = () => undefined;
  calls.length = 0;
  vi.stubGlobal('fetch', async (u: string, init: RequestInit = {}) => {
    const m = init.method ?? 'GET';
    calls.push(`${m} ${u}`);
    const b = init.body ? JSON.parse(init.body as string) : {};
    const h = handler(m, u, b);
    if (h === 'fail') throw new TypeError('down');
    let [s, v]: [number, unknown] = h ?? [200, tools];
    if (!h) {
      const mm = /\/api\/tools\/(\d+)\/(lend|return)/.exec(u);
      if (mm) {
        const t = tools.find((x) => x.id === +mm[1]!)!;
        Object.assign(t, mm[2] === 'lend' ? { borrower: b.borrower, due: b.due } : { borrower: null, due: null });
        v = t;
      }
    }
    return new Response(v === undefined ? null : JSON.stringify(v), { status: s });
  });
});
afterEach(() => vi.unstubAllGlobals());

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]!.textContent);

test('list shows statuses and sorts by name ignoring case', async () => {
  open('/');
  expect(screen.getByRole('status').textContent).toBe('Loading…');
  await screen.findByRole('table');
  expect(names()).toEqual(['Drill', 'Hammer', 'handsaw', 'Rake']);
  expect(screen.getByText(`Lent to Ana until ${day(5)}`)).toBeTruthy();
  expect(screen.getByText(`Overdue: Bruno, since ${day(-3)}`)).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('4 tools');
  expect(screen.getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort')).toBe('ascending');
  expect(screen.getByRole('columnheader', { name: 'Category' }).hasAttribute('aria-sort')).toBe(false);
});

test('sorting by category, reversing, and filters from the address', async () => {
  const user = userEvent.setup();
  open('/');
  await screen.findByRole('table');
  await user.click(screen.getByRole('button', { name: 'Category' }));
  expect(names()).toEqual(['Rake', 'Hammer', 'handsaw', 'Drill']);
  await user.click(screen.getByRole('button', { name: 'Category' }));
  expect(names()).toEqual(['Drill', 'Hammer', 'handsaw', 'Rake']);
  expect(screen.getByRole('columnheader', { name: 'Category' }).getAttribute('aria-sort')).toBe('descending');
  await user.type(screen.getByLabelText('Search'), '  ANA ');
  expect(names()).toEqual(['Drill']);
  expect(screen.getByRole('status').textContent).toBe('1 tool');
  await user.type(screen.getByLabelText('Search'), 'zzz');
  expect(screen.getByRole('status').textContent).toBe('No tools match');
});

test('filters load from the address', async () => {
  open('/?category=hand&available=1');
  await screen.findByRole('table');
  expect(names()).toEqual(['Hammer', 'handsaw']);
  expect((screen.getByLabelText('Only available') as HTMLInputElement).checked).toBe(true);
  expect((screen.getByLabelText('Category') as HTMLSelectElement).value).toBe('hand');
});

test('loading failure and try again', async () => {
  handler = () => 'fail';
  const user = userEvent.setup();
  open('/');
  expect((await screen.findByRole('alert')).textContent).toBe('The tools could not be loaded');
  handler = () => undefined;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByRole('table');
});

test('lend form validates all at once and sends nothing', async () => {
  const user = userEvent.setup();
  open('/tools/1');
  await screen.findByRole('heading', { name: 'Hammer' });
  await user.click(screen.getByRole('button', { name: 'Lend' }));
  const b = screen.getByLabelText('Borrower');
  const d = screen.getByLabelText('Due date');
  expect(b.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(b.getAttribute('aria-describedby')!)!.textContent).toBe('Say who borrows it');
  expect(document.getElementById(d.getAttribute('aria-describedby')!)!.textContent).toBe('Say when it is due');
  expect(document.activeElement).toBe(b);
  await user.type(b, 'Eva');
  await user.type(d, day(-1));
  await user.click(screen.getByRole('button', { name: 'Lend' }));
  expect(document.getElementById(d.getAttribute('aria-describedby')!)!.textContent).toBe('The date is in the past');
  expect(calls.filter((c) => c.startsWith('POST'))).toEqual([]);
  await user.clear(d);
  await user.type(d, day(2));
  await user.click(screen.getByRole('button', { name: 'Lend' }));
  await screen.findByText(`Lent to Eva until ${day(2)}`);
  expect(screen.getByRole('button', { name: 'Return' })).toBeTruthy();
});

test('return is optimistic and goes back when the server refuses', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', async (u: string, i?: RequestInit) => {
    if (String(u).endsWith('/return')) {
      await gate;
      return new Response(JSON.stringify({ error: 'Nope' }), { status: 409 });
    }
    return real(u, i);
  });
  const user = userEvent.setup();
  open('/tools/3');
  await screen.findByRole('button', { name: 'Return' });
  await user.click(screen.getByRole('button', { name: 'Return' }));
  expect(screen.getByText('Available')).toBeTruthy();
  release();
  expect((await screen.findByRole('alert')).textContent).toBe('Nope');
  expect(screen.getByText(`Lent to Ana until ${day(5)}`)).toBeTruthy();
});

test('delete dialog: focus, escape, and deleting', async () => {
  const user = userEvent.setup();
  open('/tools/1');
  await screen.findByRole('heading', { name: 'Hammer' });
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  const dlg = screen.getByRole('dialog', { name: 'Delete Hammer?' });
  expect(document.activeElement).toBe(within(dlg).getByRole('button', { name: 'Cancel' }));
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete' })));
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  handler = (m) => (m === 'DELETE' ? [204, undefined] : undefined);
  await user.click(screen.getByRole('button', { name: 'Delete it' }));
  await screen.findByRole('table');
  expect(screen.queryByText('Hammer')).toBeNull();
});

test('a server that does not answer is said, and the form stays', async () => {
  const user = userEvent.setup();
  open('/tools/1');
  await screen.findByRole('heading', { name: 'Hammer' });
  handler = () => 'fail';
  await user.type(screen.getByLabelText('Borrower'), 'Eva');
  await user.type(screen.getByLabelText('Due date'), day(3));
  await user.click(screen.getByRole('button', { name: 'Lend' }));
  expect((await screen.findByRole('alert')).textContent).toBe('The server does not answer');
  expect((screen.getByLabelText('Borrower') as HTMLInputElement).value).toBe('Eva');
});

test('new tool: empty name, server error, success', async () => {
  const user = userEvent.setup();
  open('/new');
  await user.click(screen.getByRole('button', { name: 'Add' }));
  expect(screen.getByText('Give it a name')).toBeTruthy();
  await user.type(screen.getByLabelText('Name'), 'Saw');
  handler = (m) => (m === 'POST' ? [422, { error: 'There is a Saw already' }] : undefined);
  await user.click(screen.getByRole('button', { name: 'Add' }));
  expect((await screen.findByRole('alert')).textContent).toBe('There is a Saw already');
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Saw');
  handler = (m) => (m === 'POST' ? [201, { id: 9, name: 'Saw', category: 'hand', borrower: null, due: null }] : undefined);
  await user.click(screen.getByRole('button', { name: 'Add' }));
  await screen.findByRole('heading', { name: 'Saw' });
});

test('not found and nav', async () => {
  open('/tools/99');
  expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Not found');
  expect(document.title).toBe('Not found');
  expect(screen.getByRole('link', { name: 'Tools' }).hasAttribute('aria-current')).toBe(false);
});
