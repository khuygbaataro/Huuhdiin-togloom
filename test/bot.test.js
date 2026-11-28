import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../lib/store.js';
import { processWebhook, runFollowups, isDeleteRequest } from '../lib/bot.js';

const base = {
  messages: ['ok'], send_product_image: false, next_stage: 'info', phone: null, address: null,
  customer_name: null, quantity: null, order_confirmed: false, wants_human: false, declined: false,
};

function setup(script) {
  let clock = 1_000_000;
  const sent = [];
  const alerts = [];
  const deps = {
    store: createMemoryStore(),
    messenger: {
      async sendText(psid, text, type = 'RESPONSE') { sent.push({ psid, text, type }); return true; },
      async sendImage() { return true; },
      async senderAction() { return true; },
      async getProfile() { return { first_name: 'Бат', last_name: 'Дорж' }; },
    },
    telegram: { async notify(html) { alerts.push(html); return true; } },
    brain: {
      calls: [],
      async decide(state, texts) { this.calls.push(texts); return { ...base, ...script.shift() }; },
      async followup() { return 'Сануулга'; },
    },
    now: () => clock,
    debounceMs: 0,
  };
  return { deps, sent, alerts, tick: (ms) => { clock += ms; } };
}

const msg = (psid, text, mid) => ({
  object: 'page',
  entry: [{ messaging: [{ sender: { id: psid }, recipient: { id: 'page' }, timestamp: 1, message: { mid, text } }] }],
});

test('мэндчилгээнээс захиалга хүртэл бүтэн урсгал, Telegram мэдэгдэл', async () => {
  const { deps, sent, alerts } = setup([
    { messages: ['Сайн байна уу!'], next_stage: 'info' },
    { messages: ['Утасны дугаараа бичнэ үү'], next_stage: 'phone' },
    { messages: ['Хаягаа бичнэ үү'], next_stage: 'address', phone: '99112233' },
    { messages: ['Захиалга: ... Зөв үү?'], next_stage: 'confirm', address: 'СХД 3-р хороо 5-р байр 10 тоот' },
    { messages: ['Баярлалаа!'], next_stage: 'done', order_confirmed: true },
  ]);
  const P = '1234567890123456';
  await processWebhook(msg(P, 'sain bnu', 'm1'), deps);
  await processWebhook(msg(P, 'zahialya', 'm2'), deps);
  await processWebhook(msg(P, '99112233', 'm3'), deps);
  await processWebhook(msg(P, 'СХД 3-р хороо 5-р байр 10 тоот', 'm4'), deps);
  await processWebhook(msg(P, 'tiim zuv', 'm5'), deps);

  const state = await deps.store.getState(P);
  assert.equal(state.stage, 'done');
  assert.equal(deps.store._orders.length, 1);
  assert.equal(deps.store._orders[0].phone, '99112233');
  assert.equal(deps.store._orders[0].name, 'Дорж Бат');
  assert.match(alerts[0], /Шинэ захиалга #1/);
  assert.match(sent.at(-1).text, /Захиалгын дугаар: #1/);
  assert.equal(deps.store._followups.has(P), false, 'захиалсан хүнд сануулга явуулахгүй');
});

test('давхар ирсэн мессежид (ижил mid) нэг л удаа хариулна', async () => {
  const { deps, sent } = setup([{ messages: ['a'] }, { messages: ['b'] }]);
  await processWebhook(msg('u', 'hi', 'dup'), deps);
  await processWebhook(msg('u', 'hi', 'dup'), deps);
  assert.equal(sent.length, 1);
});

test('сануулга 1 цагийн дараа UPDATE төрлөөр явна, 24 цагийн дараа явахгүй', async () => {
  const { deps, sent, tick } = setup([{ messages: ['Үнэ 130,000₮. Захиалах уу?'], next_stage: 'close' }]);
  await processWebhook(msg('u', 'une hed ve', 'x1'), deps);

  tick(30 * 60e3);
  assert.deepEqual(await runFollowups(deps), { due: 0, sent: 0 });

  tick(31 * 60e3);
  assert.deepEqual(await runFollowups(deps), { due: 1, sent: 1 });
  assert.equal(sent.at(-1).type, 'UPDATE');

  tick(19 * 3600e3); // ~20 цаг — 2-р сануулга
  assert.equal((await runFollowups(deps)).sent, 1);

  tick(5 * 3600e3); // 3 дахь сануулга байхгүй
  assert.equal((await runFollowups(deps)).sent, 0);
});

test('ажилтан гараар бичвэл бот түр зогсоно', async () => {
  const { deps, sent } = setup([{ messages: ['a'] }, { messages: ['b'] }]);
  await processWebhook(msg('u', 'hi', 'e1'), deps);
  await processWebhook({
    object: 'page',
    entry: [{ messaging: [{ sender: { id: 'page' }, recipient: { id: 'u' }, message: { is_echo: true, app_id: 999, text: 'Сайн байна уу, би менежер' } }] }],
  }, deps);
  await processWebhook(msg('u', 'za', 'e2'), deps);
  assert.equal(sent.length, 1);
});

test('"Мэдээлэл устга" гэвэл яриа, захиалга, сануулгыг устгана', async () => {
  const { deps, sent, alerts } = setup([
    { messages: ['Хаяг?'], next_stage: 'address', phone: '99112233' },
    { messages: ['Зөв үү?'], next_stage: 'confirm', address: 'БГД 5-р хороо 1-р байр 2 тоот' },
    { messages: ['Баярлалаа'], next_stage: 'done', order_confirmed: true },
    { messages: ['Үнэ 130,000₮'], next_stage: 'close' },
  ]);
  await processWebhook(msg('u', '99112233', 'd1'), deps);
  await processWebhook(msg('u', 'БГД 5-р хороо 1-р байр 2 тоот', 'd2'), deps);
  await processWebhook(msg('u', 'tiim', 'd3'), deps);
  await processWebhook(msg('u', 'une?', 'd4'), deps);
  assert.equal(deps.store._orders.length, 1);
  assert.equal(deps.store._followups.has('u'), true);

  await processWebhook(msg('u', 'medeelel mini ustga', 'd5'), deps);
  assert.equal(await deps.store.getState('u'), null);
  assert.equal(deps.store._orders.length, 0);
  assert.equal(deps.store._followups.has('u'), false);
  assert.match(sent.at(-1).text, /устгалаа/);
  assert.match(alerts.at(-1), /#1/);
});

test('устгах хүсэлт таних', () => {
  assert.equal(isDeleteRequest('Мэдээлэл устга'), true);
  assert.equal(isDeleteRequest('мэдээллийг минь устгана уу'), true);
  assert.equal(isDeleteRequest('Delete my data please'), true);
  assert.equal(isDeleteRequest('үнэ хэд вэ'), false);
});

test('AI алдаа гарвал хэрэглэгчид утасны дугаар өгч, Telegram-д мэдэгдэнэ', async () => {
  const { deps, sent, alerts } = setup([]);
  deps.brain.decide = async () => { throw new Error('boom'); };
  await processWebhook(msg('u', 'hi', 'f1'), deps);
  assert.match(sent[0].text, /80909252/);
  assert.match(alerts[0], /AI алдаа/);
});
