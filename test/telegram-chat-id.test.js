import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectChats, GET } from '../api/telegram-chat-id.js';

test('getUpdates-аас чатуудыг ялгана', () => {
  const chats = collectChats([
    { my_chat_member: { chat: { id: -4001, title: 'Lego togloom admin', type: 'group' } } },
    { message: { chat: { id: -4001, title: 'Lego togloom admin', type: 'group' }, migrate_to_chat_id: -1004001 } },
    { message: { chat: { id: 555, first_name: 'Бат', type: 'private' } } },
  ]);
  assert.equal(chats.length, 2);
  assert.deepEqual(chats[0], { id: -4001, title: 'Lego togloom admin', type: 'group', migrated_to: -1004001 });
  assert.equal(chats[1].title, 'Бат');
});

test('key-гүй бол 401', async () => {
  process.env.CRON_SECRET = 'cs';
  const res = await GET(new Request('https://x/api/telegram-chat-id?key=bad'));
  assert.equal(res.status, 401);
});
