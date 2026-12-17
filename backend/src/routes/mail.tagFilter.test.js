import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/db.js', () => ({ query: vi.fn() }));
vi.mock('../middleware/auth.js', () => ({
  requireAuth: (req, _res, next) => {
    req.session = { userId: 'user-1' };
    next();
  },
}));
vi.mock('../index.js', () => ({ imapManager: {} }));

import express from 'express';
import mailRoutes from './mail.js';
import { query } from '../services/db.js';

const T1 = '00000000-0000-4000-8000-0000000000e1';
const T2 = '00000000-0000-4000-8000-0000000000e2';

describe('GET /api/mail/messages with a tag filter', () => {
  let server;
  let base;

  beforeAll(async () => {
    const app = express();
    app.use('/api/mail', mailRoutes);
    await new Promise(resolve => { server = app.listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(async () => { await new Promise(resolve => server.close(resolve)); });
  beforeEach(() => {
    query.mockReset();
    query.mockImplementation(async (sql) => (sql.includes('FROM email_accounts')
      ? { rows: [{ id: 'acc-1', include_in_unified_inbox: true }] }
      : sql.includes('COUNT(*)') ? { rows: [{ n: 0 }] } : { rows: [] }));
  });

  const get = (qs) => fetch(`${base}/api/mail/messages?${qs}`);
  const listSql = () => query.mock.calls.map(([sql]) => sql).find((sql) => sql.includes('LIMIT'));

  it('passes the tags and the mode on to the list query', async () => {
    const response = await get(`tags=${T1},${T2}&tagMode=all`);
    expect(response.status).toBe(200);
    expect(listSql()).toContain('(SELECT COUNT(*) FROM message_tags mt');
    expect(query.mock.calls.find(([sql]) => sql.includes('LIMIT'))[1]).toContain(2);
  });

  it('refuses a malformed tag filter instead of listing the unfiltered folder', async () => {
    for (const qs of ['tags=not-a-uuid', `tags=${T1}&tagMode=and`, `tags=${T1}&tags=${T2}`]) {
      const response = await get(qs);
      expect(response.status, qs).toBe(400);
    }
    expect(listSql()).toBeUndefined();
  });
});
