import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDecision, newState, normalizePhone, extractPhone, shouldFollowUp } from '../lib/flow.js';

const base = {
  messages: ['Сайн байна уу'], send_product_image: false, next_stage: 'info', phone: null, address: null,
  customer_name: null, quantity: null, order_confirmed: false, wants_human: false, declined: false,
};
const d = (o) => ({ ...base, ...o });

test('утасны дугаар хэвийн болгох', () => {
  assert.equal(normalizePhone('9911 2233'), '99112233');
  assert.equal(normalizePhone('+976 8090-9252'), '80909252');
  assert.equal(normalizePhone('1234'), null);
  assert.equal(normalizePhone('12345678'), null);
  assert.equal(extractPhone('dugaar mini 9911-2233 shuu'), '99112233');
  assert.equal(extractPhone('130000 tugrug'), null);
});

test('утасгүйгээр confirm руу орохгүй', () => {
  const s = { ...newState('u1', 0), stage: 'close' };
  const r = applyDecision(s, d({ next_stage: 'confirm' }), 'захиална', 1);
  assert.equal(r.state.stage, 'phone');
});

test('хаяггүйгээр confirm руу орохгүй', () => {
  const s = { ...newState('u1', 0), stage: 'phone' };
  const r = applyDecision(s, d({ next_stage: 'confirm', phone: '99112233' }), '99112233', 1);
  assert.equal(r.state.phone, '99112233');
  assert.equal(r.state.stage, 'address');
});

test('AI дугаарыг алгассан ч текстээс авна', () => {
  const s = { ...newState('u1', 0), stage: 'phone' };
  const r = applyDecision(s, d({ next_stage: 'address' }), 'mini dugaar 88112233', 1);
  assert.equal(r.state.phone, '88112233');
  assert.equal(r.state.stage, 'address');
});

test('буруу дугаар өгвөл дахин асууна', () => {
  const s = { ...newState('u1', 0), stage: 'phone' };
  const r = applyDecision(s, d({ next_stage: 'address', phone: '12345', messages: ['Хаягаа бичнэ үү'] }), '12345', 1);
  assert.equal(r.state.stage, 'phone');
  assert.match(r.messages[0], /8 оронтой/);
});

test('захиалга зөвхөн confirm шатанд зөвшөөрсний дараа үүснэ', () => {
  const ready = { ...newState('u1', 0), phone: '99112233', address: 'БЗД 8-р хороо 12-р байр 34 тоот' };

  const early = applyDecision({ ...ready, stage: 'address' }, d({ order_confirmed: true, next_stage: 'done' }), 'тийм', 1);
  assert.equal(early.actions.some((a) => a.type === 'order'), false);
  assert.equal(early.state.stage, 'confirm');

  const ok = applyDecision({ ...ready, stage: 'confirm' }, d({ order_confirmed: true, next_stage: 'done' }), 'тийм зөв', 1);
  assert.equal(ok.actions.some((a) => a.type === 'order'), true);
  assert.equal(ok.state.stage, 'done');
});

test('хоосон хариултад нөөц мессеж явуулна, 3-аас олон бөмбөлөг хасагдана', () => {
  const s = newState('u1', 0);
  assert.equal(applyDecision(s, d({ messages: [] }), 'hi', 1).messages.length, 1);
  assert.equal(applyDecision(s, d({ messages: ['1', '2', '3', '4', '5'] }), 'hi', 1).messages.length, 3);
});

test('сануулгын нөхцөл', () => {
  const opts = { delaysMin: [60, 1200], windowMs: 23.5 * 3600e3 };
  const s = { ...newState('u1', 0), stage: 'close' };
  assert.equal(shouldFollowUp(s, 3600e3, opts), true);
  assert.equal(shouldFollowUp({ ...s, stage: 'done' }, 3600e3, opts), false);
  assert.equal(shouldFollowUp({ ...s, declines: 2 }, 3600e3, opts), false);
  assert.equal(shouldFollowUp({ ...s, followupsSent: 2 }, 3600e3, opts), false);
  assert.equal(shouldFollowUp(s, 24 * 3600e3, opts), false); // 24 цагийн цонхноос гарсан
});
