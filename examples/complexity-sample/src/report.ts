export interface Order { id: string; userId: string; total: number; tags: string[] }
export interface User { id: string; name: string }

// planted: O(n*m) lookup inside a loop
export function attachUsers(orders: Order[], users: User[]) {
  const out = [];
  for (const o of orders) {
    const u = users.find((x) => x.id === o.userId);
    out.push({ ...o, userName: u ? u.name : 'unknown' });
  }
  return out;
}

// planted: sequential awaits + array copy in a loop
export async function loadAll(ids: string[], fetchOne: (id: string) => Promise<string>) {
  let acc: string[] = [];
  for (const id of ids) {
    const v = await fetchOne(id);
    acc = [...acc, v];
  }
  return acc;
}

// planted: long if-chain
export function discount(kind: string, total: number) {
  if (kind === 'gold') return total * 0.8;
  else if (kind === 'silver') return total * 0.9;
  else if (kind === 'bronze') return total * 0.95;
  else if (kind === 'staff') return total * 0.7;
  else if (kind === 'vip') return total * 0.75;
  return total;
}
