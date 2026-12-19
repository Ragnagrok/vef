import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { Link, NavLink, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError, call, categoryLabel, statusText, today } from './api';
import type { Category, Tool } from './api';

type Store = {
  tools: Tool[] | null;
  failed: boolean;
  reload: () => void;
  replace: (t: Tool) => void;
  add: (t: Tool) => void;
  remove: (id: number) => void;
};
const StoreCtx = createContext<Store>(null!);
const useStore = () => useContext(StoreCtx);

function useTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'The server does not answer');

export function App() {
  const [tools, setTools] = useState<Tool[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFailed(false);
    call<Tool[]>('GET', '/api/tools').then(
      (t) => live && setTools(t),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  const store = useMemo<Store>(
    () => ({
      tools,
      failed,
      reload: () => setAttempt((n) => n + 1),
      replace: (t) => setTools((l) => l && l.map((x) => (x.id === t.id ? t : x))),
      add: (t) => setTools((l) => (l ? [...l, t] : l)),
      remove: (id) => setTools((l) => l && l.filter((x) => x.id !== id)),
    }),
    [tools, failed],
  );

  return (
    <StoreCtx.Provider value={store}>
      <nav aria-label="Main">
        <NavLink to="/" end>
          Tools
        </NavLink>{' '}
        <NavLink to="/new">Add a tool</NavLink>
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<Loaded><List /></Loaded>} />
          <Route path="/tools/:id" element={<Loaded><ToolPage /></Loaded>} />
          <Route path="/new" element={<NewTool />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </StoreCtx.Provider>
  );
}

function NotFound() {
  useTitle('Not found');
  return <h1>Not found</h1>;
}

function Loaded({ children }: { children: ReactNode }) {
  const { tools, failed, reload } = useStore();
  if (tools) return <>{children}</>;
  if (failed)
    return (
      <div>
        <div role="alert">The tools could not be loaded</div>
        <button type="button" onClick={reload}>
          Try again
        </button>
      </div>
    );
  return <div role="status">Loading…</div>;
}

type SortKey = 'name' | 'category';

function List() {
  useTitle('Tools');
  const { tools } = useStore();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'name', desc: false });
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const available = params.get('available') === '1';

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const byName = (a: Tool, b: Tool) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    const list = (tools ?? []).filter(
      (t) =>
        (!needle || t.name.toLowerCase().includes(needle) || (t.borrower ?? '').toLowerCase().includes(needle)) &&
        (!category || t.category === category) &&
        (!available || !t.borrower),
    );
    const dir = sort.desc ? -1 : 1;
    return list.sort((a, b) => {
      if (sort.key === 'name') return dir * byName(a, b);
      const c = categoryLabel[a.category].toLowerCase().localeCompare(categoryLabel[b.category].toLowerCase());
      return c !== 0 ? dir * c : byName(a, b);
    });
  }, [tools, q, category, available, sort]);

  const press = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: false }));
  const aria = (key: SortKey) => (sort.key === key ? (sort.desc ? 'descending' : 'ascending') : undefined);

  return (
    <div>
      <h1>Tools</h1>
      <div>
        <label>
          Search <input type="search" value={q} onChange={(e) => set('q', e.target.value)} />
        </label>{' '}
        <label>
          Category{' '}
          <select value={category} onChange={(e) => set('category', e.target.value)}>
            <option value="">All</option>
            <option value="hand">Hand tools</option>
            <option value="power">Power tools</option>
            <option value="garden">Garden</option>
          </select>
        </label>{' '}
        <label>
          <input type="checkbox" checked={available} onChange={(e) => set('available', e.target.checked ? '1' : '')} /> Only
          available
        </label>
      </div>
      <div role="status">{shown.length === 0 ? 'No tools match' : shown.length === 1 ? '1 tool' : `${shown.length} tools`}</div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th aria-sort={aria('name')}>
                <button type="button" onClick={() => press('name')}>
                  Name
                </button>
              </th>
              <th aria-sort={aria('category')}>
                <button type="button" onClick={() => press('category')}>
                  Category
                </button>
              </th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link to={`/tools/${t.id}`}>{t.name}</Link>
                </td>
                <td>{categoryLabel[t.category]}</td>
                <td>{statusText(t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ToolPage() {
  const { id } = useParams();
  const { tools } = useStore();
  const tool = tools?.find((t) => String(t.id) === id);
  if (!tool) return <NotFound />;
  return <ToolView key={tool.id} tool={tool} />;
}

function ToolView({ tool }: { tool: Tool }) {
  useTitle(tool.name);
  const store = useStore();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'lend' | 'return' | 'delete' | null>(null);
  const [borrower, setBorrower] = useState('');
  const [due, setDue] = useState('');
  const [problems, setProblems] = useState<{ borrower?: string; due?: string }>({});
  const [confirm, setConfirm] = useState(false);
  const borrowerRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const bid = useId();
  const did = useId();
  const lent = !!tool.borrower;

  const lend = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const p: { borrower?: string; due?: string } = {};
    if (!borrower.trim()) p.borrower = 'Say who borrows it';
    if (!due) p.due = 'Say when it is due';
    else if (due < today()) p.due = 'The date is in the past';
    setProblems(p);
    if (p.borrower) return void borrowerRef.current?.focus();
    if (p.due) return void dueRef.current?.focus();
    setBusy('lend');
    try {
      store.replace(await call<Tool>('POST', `/api/tools/${tool.id}/lend`, { borrower: borrower.trim(), due }));
      setBorrower('');
      setDue('');
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(null);
    }
  };

  const giveBack = async () => {
    setError(null);
    setBusy('return');
    const before = tool;
    store.replace({ ...tool, borrower: null, due: null });
    try {
      store.replace(await call<Tool>('POST', `/api/tools/${tool.id}/return`));
    } catch (err) {
      store.replace(before);
      setError(message(err));
    } finally {
      setBusy(null);
    }
  };

  const closeDialog = () => {
    setConfirm(false);
    setTimeout(() => deleteRef.current?.focus(), 0);
  };

  const doDelete = async () => {
    setError(null);
    setBusy('delete');
    try {
      await call<void>('DELETE', `/api/tools/${tool.id}`);
      store.remove(tool.id);
      navigate('/');
    } catch (err) {
      setError(message(err));
      setConfirm(false);
      setTimeout(() => deleteRef.current?.focus(), 0);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <h1>{tool.name}</h1>
      <p>{categoryLabel[tool.category]}</p>
      <p>{statusText(tool)}</p>
      {error && <div role="alert">{error}</div>}
      {!lent && (
        <form onSubmit={lend} noValidate>
          <div>
            <label>
              Borrower
              <input
                ref={borrowerRef}
                value={borrower}
                onChange={(e) => setBorrower(e.target.value)}
                aria-invalid={problems.borrower ? true : undefined}
                aria-describedby={problems.borrower ? bid : undefined}
              />
            </label>
            {problems.borrower && <div id={bid}>{problems.borrower}</div>}
          </div>
          <div>
            <label>
              Due date
              <input
                ref={dueRef}
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                aria-invalid={problems.due ? true : undefined}
                aria-describedby={problems.due ? did : undefined}
              />
            </label>
            {problems.due && <div id={did}>{problems.due}</div>}
          </div>
          <button type="submit" disabled={busy === 'lend'}>
            Lend
          </button>
        </form>
      )}
      {lent && (
        <button type="button" onClick={giveBack} disabled={busy === 'return'}>
          Return
        </button>
      )}{' '}
      <button type="button" ref={deleteRef} onClick={() => setConfirm(true)} disabled={busy === 'delete'}>
        Delete
      </button>
      {confirm && <ConfirmDialog name={tool.name} busy={busy === 'delete'} onYes={doDelete} onCancel={closeDialog} />}
    </div>
  );
}

function ConfirmDialog({ name, busy, onYes, onCancel }: { name: string; busy: boolean; onYes: () => void; onCancel: () => void }) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
    } else if (e.key === 'Tab') {
      const items = [cancelRef.current, yesRef.current].filter((x): x is HTMLButtonElement => !!x && !x.disabled);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  return (
    <div className="backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={keys} className="dialog">
        <h2 id={titleId}>{`Delete ${name}?`}</h2>
        <button type="button" ref={yesRef} onClick={onYes} disabled={busy}>
          Delete it
        </button>{' '}
        <button type="button" ref={cancelRef} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function NewTool() {
  useTitle('Add a tool');
  const store = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('hand');
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const nid = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setProblem('Give it a name');
      nameRef.current?.focus();
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const t = await call<Tool>('POST', '/api/tools', { name: name.trim(), category });
      store.add(t);
      navigate(`/tools/${t.id}`);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <div>
      <h1>Add a tool</h1>
      {error && <div role="alert">{error}</div>}
      <form onSubmit={submit} noValidate>
        <div>
          <label>
            Name
            <input
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? nid : undefined}
            />
          </label>
          {problem && <div id={nid}>{problem}</div>}
        </div>
        <div>
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              <option value="hand">Hand tools</option>
              <option value="power">Power tools</option>
              <option value="garden">Garden</option>
            </select>
          </label>
        </div>
        <button type="submit" disabled={busy}>
          Add
        </button>
      </form>
    </div>
  );
}
