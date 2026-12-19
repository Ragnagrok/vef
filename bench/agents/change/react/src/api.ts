export type Category = 'hand' | 'power' | 'garden';
export type Tool = { id: number; name: string; category: Category; borrower: string | null; due: string | null };

export const categoryLabel: Record<Category, string> = { hand: 'Hand tools', power: 'Power tools', garden: 'Garden' };
export const noAnswer = 'The server does not answer';

export class ApiError extends Error {}

export async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(noAnswer);
  }
  let data: unknown;
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
    if (res.ok && res.status !== 204) throw new ApiError(noAnswer);
  }
  if (!res.ok) {
    const e = (data as { error?: unknown } | undefined)?.error;
    throw new ApiError(typeof e === 'string' && e ? e : noAnswer);
  }
  return data as T;
}

export const pad = (n: number) => String(n).padStart(2, '0');
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function statusText(t: Tool): string {
  if (!t.borrower || !t.due) return 'Available';
  return t.due < today() ? `Overdue: ${t.borrower}, since ${t.due}` : `Lent to ${t.borrower} until ${t.due}`;
}
