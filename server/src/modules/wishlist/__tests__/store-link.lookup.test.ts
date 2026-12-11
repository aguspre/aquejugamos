import { describe, expect, it, vi } from 'vitest';

const answers: Record<string, { address: string; family: number }[]> = {
  'rebind.example.com': [{ address: '10.0.0.5', family: 4 }],
  'mixed.example.com': [
    { address: '93.184.216.34', family: 4 },
    { address: '127.0.0.1', family: 4 },
  ],
  'tienda.example.com': [{ address: '93.184.216.34', family: 4 }],
};

vi.mock('node:dns', () => ({
  lookup: (
    hostname: string,
    _options: unknown,
    callback: (err: Error | null, addresses: { address: string; family: number }[]) => void,
  ) => callback(null, answers[hostname] ?? []),
}));

const { safeLookup } = await import('../store-link.js');

function resolve(hostname: string, options: { all?: boolean } = {}) {
  return new Promise<{ err: NodeJS.ErrnoException | null; address: unknown }>((done) => {
    safeLookup(hostname, options, (err, address) => done({ err, address }));
  });
}

describe('safeLookup', () => {
  it('rechaza dominios que resuelven a IPs internas (DNS rebinding)', async () => {
    const { err } = await resolve('rebind.example.com');
    expect(err?.code).toBe('EBLOCKEDADDRESS');
  });

  it('rechaza si alguna de las IPs resueltas es interna', async () => {
    const { err } = await resolve('mixed.example.com', { all: true });
    expect(err?.code).toBe('EBLOCKEDADDRESS');
  });

  it('permite IPs públicas', async () => {
    expect(await resolve('tienda.example.com')).toEqual({ err: null, address: '93.184.216.34' });
    const all = await resolve('tienda.example.com', { all: true });
    expect(all.address).toEqual([{ address: '93.184.216.34', family: 4 }]);
  });

  it('rechaza dominios sin resolución', async () => {
    const { err } = await resolve('nada.example.com');
    expect(err?.code).toBe('EBLOCKEDADDRESS');
  });
});
