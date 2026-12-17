import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

vi.mock('./db.js', () => ({ query: vi.fn() }));
import { query } from './db.js';
import { listMessages } from './messageService.js';

const migration = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../migrations/0079_tags.sql'), 'utf8');
const U1 = '00000000-0000-4000-8000-000000000001';
const U2 = '00000000-0000-4000-8000-000000000002';
const A1 = '00000000-0000-4000-8000-0000000000a1';
const A2 = '00000000-0000-4000-8000-0000000000a2';
const A3 = '00000000-0000-4000-8000-0000000000a3';
const WORK = '00000000-0000-4000-8000-0000000000d1';
const TRAVEL = '00000000-0000-4000-8000-0000000000d2';
const OTHERS = '00000000-0000-4000-8000-0000000000d3';

// The list's tag filter, run against the real tags migration in a throwaway schema of an explicitly
// supplied database. User 1 has two accounts in All Inboxes; user 2 has one.
describe.skipIf(!process.env.MAILFLOW_TEST_DATABASE_URL)('listMessages tag filter (PostgreSQL)', () => {
  let db;
  const schema = `tag_filter_test_${process.pid}`;
  const subjects = (page) => page.messages.map((m) => m.subject).sort();
  const list = (opts) => listMessages({ userId: U1, folder: 'INBOX', limit: 50, ...opts });

  beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.MAILFLOW_TEST_DATABASE_URL });
    await db.connect();
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema}; SET search_path TO ${schema}, public`);
    await db.query(`
      CREATE TABLE users (id uuid PRIMARY KEY);
      CREATE TABLE email_accounts (id uuid PRIMARY KEY, user_id uuid REFERENCES users(id), enabled boolean,
        include_in_unified_inbox boolean, name text, email_address text, color text, folder_mappings jsonb);
      CREATE TABLE folders (account_id uuid, path text, name text, delimiter text, special_use text,
        total_count integer DEFAULT 0, unread_count integer DEFAULT 0);
      CREATE TABLE messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid, folder text,
        uid bigint, message_id text, in_reply_to text, thread_references text, thread_id text, thread_key text,
        date timestamptz, is_deleted boolean DEFAULT false, subject text, from_name text, from_email text,
        to_addresses jsonb, cc_addresses jsonb, reply_to jsonb, snippet text, is_read boolean DEFAULT false,
        is_starred boolean DEFAULT false, has_attachments boolean DEFAULT false, category text,
        list_unsubscribe text, list_unsubscribe_post text, delivery_addresses jsonb, spam_verdict text,
        spam_user_override text, spam_score_ml real, flags jsonb, unsubscribed_at timestamptz);
      CREATE TABLE contacts (id uuid, user_id uuid, primary_email text, photo_data text);
      INSERT INTO users VALUES ('${U1}'), ('${U2}');
      INSERT INTO email_accounts VALUES
        ('${A1}', '${U1}', true, true, 'Work', 'me@work.example', '#111111', NULL),
        ('${A2}', '${U1}', true, true, 'Home', 'me@home.example', '#222222', NULL),
        ('${A3}', '${U2}', true, true, 'Theirs', 'them@x.example', '#333333', NULL);
      -- The folders' own counts are of all their mail; a tag filter must not report them.
      INSERT INTO folders (account_id, path, name, delimiter, total_count, unread_count) VALUES
        ('${A1}', 'INBOX', 'INBOX', '/', 500, 50), ('${A2}', 'INBOX', 'INBOX', '/', 500, 50),
        ('${A1}', 'Archive', 'Archive', '/', 500, 50)`);
    await db.query(migration);
    await db.query(`INSERT INTO tag_definitions (id, user_id, name) VALUES
      ('${WORK}', '${U1}', 'Work'), ('${TRAVEL}', '${U1}', 'Travel'), ('${OTHERS}', '${U2}', 'Others')`);

    // [account, folder, Message-ID, subject, tags]. "a1 archived" is the same email as a1, filed in
    // Archive; "no id" has no Message-ID, so its tags are keyed by its row id.
    const mail = [
      [A1, 'INBOX', '<a1@x>', 'a1', [WORK, TRAVEL]],
      [A1, 'INBOX', '<a2@x>', 'a2', [WORK]],
      [A1, 'INBOX', '<a3@x>', 'a3', []],
      [A1, 'Archive', '<a1@x>', 'a1 archived', []],
      [A1, 'Archive', '<a4@x>', 'a4 archived', []],
      [A1, 'INBOX', null, 'no id', [TRAVEL]],
      [A2, 'INBOX', '<b1@x>', 'b1', [TRAVEL]],
      [A2, 'INBOX', '<b2@x>', 'b2', [WORK, TRAVEL]],
      [A3, 'INBOX', '<c1@x>', 'c1', [OTHERS]],
    ];
    let uid = 0;
    for (const [account, folder, messageId, subject, tags] of mail) {
      uid += 1;
      const { rows: [row] } = await db.query(
        `INSERT INTO messages (account_id, folder, uid, message_id, thread_id, thread_key, date, subject, snippet)
         VALUES ($1, $2, $3, $4, $5, $5, $6, $7, 'text') RETURNING id`,
        [account, folder, uid, messageId, messageId || `t${uid}`, new Date(Date.UTC(2026, 10, 1, 0, uid)), subject],
      );
      for (const tag of tags) {
        await db.query('INSERT INTO message_tags (account_id, email_key, tag_id) VALUES ($1, tag_email_key($2, $3), $4)',
          [account, messageId, row.id, tag]);
      }
    }
    // A row that should never exist: user 2's tag on user 1's email. Filtering by it as user 1 must
    // still find nothing, because only the user's own tags count.
    await db.query(`INSERT INTO message_tags (account_id, email_key, tag_id) VALUES ('${A1}', '<a3@x>', '${OTHERS}')`);
    query.mockImplementation((sql, params) => db.query(sql, params));
  });
  afterAll(async () => {
    await db?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db?.end();
  });

  it('OR: All Inboxes lists every message carrying any of the tags, across both accounts', async () => {
    const page = await list({ tagFilter: { ids: [WORK, TRAVEL], mode: 'any' } });
    expect(subjects(page)).toEqual(['a1', 'a2', 'b1', 'b2', 'no id']);
    expect(page.total).toBe(5);
  });

  it('AND: All Inboxes lists only the messages carrying every tag, across both accounts', async () => {
    const page = await list({ tagFilter: { ids: [WORK, TRAVEL], mode: 'all' } });
    expect(subjects(page)).toEqual(['a1', 'b2']);
    expect(page.total).toBe(2);
  });

  it('one tag in one account', async () => {
    const work = await list({ accountId: A1, tagFilter: { ids: [WORK], mode: 'any' } });
    expect(subjects(work)).toEqual(['a1', 'a2']);
    expect(work.total).toBe(2);
    const both = await list({ accountId: A2, tagFilter: { ids: [WORK, TRAVEL], mode: 'all' } });
    expect(subjects(both)).toEqual(['b2']);
    expect(both.total).toBe(1);
  });

  it('pages through the matches on the server, with the total of the matches', async () => {
    const filter = { ids: [WORK, TRAVEL], mode: 'any' };
    const first = await list({ tagFilter: filter, limit: 2, offset: 0 });
    const second = await list({ tagFilter: filter, limit: 2, offset: 2 });
    const third = await list({ tagFilter: filter, limit: 2, offset: 4 });
    expect([first, second, third].map((p) => p.messages.length)).toEqual([2, 2, 1]);
    expect([first, second, third].map((p) => p.total)).toEqual([5, 5, 5]);
    const seen = [...first.messages, ...second.messages, ...third.messages].map((m) => m.subject);
    expect(new Set(seen).size).toBe(5);
  });

  it('a tag follows the email into another folder', async () => {
    const page = await list({ accountId: A1, folder: 'Archive', tagFilter: { ids: [TRAVEL], mode: 'any' } });
    expect(subjects(page)).toEqual(['a1 archived']);
  });

  it('combines with the unread filter and the threaded list', async () => {
    await db.query("UPDATE messages SET is_read = true WHERE subject = 'b2'");
    try {
      const unread = await list({ unreadOnly: 'true', tagFilter: { ids: [WORK, TRAVEL], mode: 'all' } });
      expect(subjects(unread)).toEqual(['a1']);
      expect(unread.total).toBe(1);
    } finally {
      await db.query("UPDATE messages SET is_read = false WHERE subject = 'b2'");
    }
    const threaded = await list({ threaded: 'true', tagFilter: { ids: [WORK, TRAVEL], mode: 'all' } });
    expect(subjects(threaded)).toEqual(['a1', 'b2']);
    expect(threaded.total).toBe(2);
  });

  it("matches nothing on another user's tag, and AND with it matches nothing either", async () => {
    expect((await list({ tagFilter: { ids: [OTHERS], mode: 'any' } })).messages).toEqual([]);
    const page = await list({ tagFilter: { ids: [WORK, OTHERS], mode: 'all' } });
    expect(page.messages).toEqual([]);
    expect(page.total).toBe(0);
  });

  it('without a filter the list and its total are the folders\' as before', async () => {
    const page = await list({});
    expect(page.messages).toHaveLength(6);
    expect(page.total).toBe(1000);
  });
});
