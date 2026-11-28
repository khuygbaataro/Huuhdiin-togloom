// Ботын үндсэн зохион байгуулалт: webhook event → дараалал → AI → хариулт / захиалга / сануулга.
import { cfg } from './config.js';
import { knowledge } from '../knowledge/knowledge.js';
import { applyDecision, newState, pushHistory, shouldFollowUp, formatPrice } from './flow.js';
import { followupTemplate } from './brain.js';
import { escapeHtml, ubTime } from './telegram.js';
import { BOT_METADATA } from './messenger.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function describeMessage(message) {
  if (message.text) return message.text;
  const types = (message.attachments || []).map((a) => a.type);
  if (message.sticker_id) return '[Хэрэглэгч стикер/like илгээв]';
  if (types.length) return `[Хэрэглэгч ${types.join(', ')} илгээв]`;
  return '[Хэрэглэгч хоосон мессеж илгээв]';
}

// "Мэдээлэл устга", "medeelel ustga", "мэдээллийг минь устгана уу", "delete my data"
export function isDeleteRequest(text) {
  const t = String(text || '').toLowerCase();
  return /(мэдээл\S*|medeel\S*)\s+(минь\s+|mini\s+|maani\s+)?(устга|ustga)/.test(t) || /delete\s+my\s+data/.test(t);
}

/** Meta-гийн webhook body-г боловсруулна. */
export async function processWebhook(body, deps) {
  const byUser = new Map();

  for (const entry of body.entry || []) {
    for (const ev of entry.messaging || []) {
      // Пэйжээс илгээсэн мессежийн "echo"
      if (ev.message?.is_echo) {
        await handleEcho(ev, deps);
        continue;
      }
      const psid = ev.sender?.id;
      if (!psid) continue;

      let text = null;
      if (ev.message) {
        if (ev.message.mid && !(await deps.store.markProcessed(ev.message.mid))) continue;
        text = describeMessage(ev.message);
      } else if (ev.postback) {
        text = ev.postback.payload === 'GET_STARTED'
          ? '[Хэрэглэгч "Эхлэх" товч дарав]'
          : ev.postback.title || ev.postback.payload;
      }
      if (!text) continue;
      if (!byUser.has(psid)) byUser.set(psid, []);
      byUser.get(psid).push({ text, at: ev.timestamp || deps.now() });
    }
  }

  await Promise.all(
    [...byUser.entries()].map(async ([psid, items]) => {
      for (const item of items) await deps.store.pushPending(psid, item);
      await processUser(psid, deps);
    }),
  );
}

// Админ Page Inbox-оос гараар бичвэл ботыг тухайн хүнд түр зогсооно.
export async function handleEcho(ev, deps) {
  const echo = ev.message;
  // Ботын өөрийн мессеж бол алгасна
  if (echo.metadata === BOT_METADATA) return;
  if (cfg.appId && String(echo.app_id) === String(cfg.appId)) return;
  const psid = ev.recipient?.id;
  if (!psid) return;
  const now = deps.now();
  const state = (await deps.store.getState(psid)) || newState(psid, now);
  state.pausedUntil = now + cfg.humanPauseHours * 3600 * 1000;
  if (echo.text) pushHistory(state, 'assistant', `[Ажилтан]: ${echo.text}`, cfg.historyLimit);
  await deps.store.saveState(psid, state);
  await deps.store.unscheduleFollowup(psid);
}

/** Нэг хэрэглэгчийн хүлээгдэж буй мессежүүдийг түгжээтэйгээр дараалуулан боловсруулна. */
export async function processUser(psid, deps) {
  const debounce = deps.debounceMs ?? cfg.debounceMs;
  for (let round = 0; round < 3; round++) {
    if (!(await deps.store.acquireLock(psid, 55))) return; // өөр процесс боловсруулж байна
    try {
      if (debounce) await sleep(debounce);
      let items;
      while ((items = await deps.store.drainPending(psid)).length) {
        await handleBatch(psid, items, deps);
      }
    } finally {
      await deps.store.releaseLock(psid);
    }
    if ((await deps.store.pendingCount(psid)) === 0) return;
  }
}

export async function handleBatch(psid, items, deps) {
  const { store, messenger, brain } = deps;
  const now = deps.now();
  const state = (await store.getState(psid)) || newState(psid, now);
  const texts = items.map((i) => i.text);
  const userText = texts.join('\n');

  // "Мэдээлэл устга" — нууцлалын бодлогод амласан автомат устгалт (ажилтны түр зогсолттой үед ч ажиллана)
  if (isDeleteRequest(userText)) {
    const orderIds = state.orders || [];
    await store.deleteUser(psid, orderIds);
    await messenger.sendText(psid, 'Таны хадгалагдсан мэдээллийг (яриа, утас, хаяг, захиалгын бүртгэл) устгалаа. Дахин хэрэгтэй үедээ бичээрэй 🙏');
    await deps.telegram.notify(
      `🗑 Хэрэглэгч мэдээллээ устгуулав (PSID ${escapeHtml(psid)}).` +
        (orderIds.length ? `\nTelegram дахь захиалга #${orderIds.join(', #')}-ийн мэдэгдлийг гараар устгана уу.` : ''),
    );
    return;
  }

  // Ажилтан гараар харилцаж байгаа бол бот хариулахгүй
  if (state.pausedUntil && state.pausedUntil > now) {
    pushHistory(state, 'user', userText, cfg.historyLimit);
    state.lastUserAt = now;
    await store.saveState(psid, state);
    return;
  }

  await messenger.senderAction(psid, 'mark_seen');
  await messenger.senderAction(psid, 'typing_on');

  let decision;
  try {
    decision = await brain.decide(state, texts);
  } catch (err) {
    console.error('[brain] алдаа', err);
    await messenger.sendText(psid, `Уучлаарай, систем түр ачаалалтай байна. Яаралтай бол ${knowledge.support.phone} дугаарт залгаарай 🙏`);
    await deps.telegram.notify(`⚠️ AI алдаа (PSID ${escapeHtml(psid)}): ${escapeHtml(err.message)}`);
    pushHistory(state, 'user', userText, cfg.historyLimit);
    state.lastUserAt = now;
    await store.saveState(psid, state);
    return;
  }

  const { state: next, actions, messages } = applyDecision(state, decision, userText, now);
  pushHistory(next, 'user', userText, cfg.historyLimit);

  // Захиалгыг мессеж илгээхээс өмнө хадгална — ингэснээр дугаарыг нь хэлж чадна.
  const sent = [...messages];
  if (actions.some((a) => a.type === 'order')) {
    const order = await createOrder(next, deps);
    const extra = `Захиалгын дугаар: #${order.id}`;
    actions.push({ type: 'text', text: extra });
    sent.push(extra);
  }

  for (const a of actions) {
    if (a.type === 'text') await messenger.sendText(psid, a.text);
    else if (a.type === 'image') await messenger.sendImage(psid, a.url);
    else if (a.type === 'human') {
      await deps.telegram.notify(
        `🙋 Хүнтэй ярих / гомдол\nPSID: ${escapeHtml(psid)}\nУтас: ${escapeHtml(next.phone || '—')}\nМессеж: ${escapeHtml(userText)}`,
      );
    }
  }
  pushHistory(next, 'assistant', sent.join('\n'), cfg.historyLimit);

  // Сануулгын хуваарь: хэрэглэгчийн сүүлийн мессежээс тоолно
  next.followupsSent = 0;
  if (shouldFollowUp(next, now, { delaysMin: cfg.followupDelaysMin, windowMs: cfg.followupWindowMs })) {
    await store.scheduleFollowup(psid, next.lastUserAt + cfg.followupDelaysMin[0] * 60000);
  } else {
    await store.unscheduleFollowup(psid);
  }

  await store.saveState(psid, next);
}

async function createOrder(state, deps) {
  const id = await deps.store.nextOrderId();
  const profile = await deps.messenger.getProfile(state.psid);
  const fbName = profile ? [profile.last_name, profile.first_name].filter(Boolean).join(' ') : null;
  const p = knowledge.product;
  const order = {
    id,
    psid: state.psid,
    product: p.name,
    quantity: state.quantity || 1,
    unitPrice: p.price,
    total: p.price * (state.quantity || 1),
    phone: state.phone,
    address: state.address,
    name: state.name || fbName,
    createdAt: deps.now(),
  };
  await deps.store.saveOrder(order);
  state.orders = [...(state.orders || []), id];

  await deps.telegram.notify(
    [
      `🛒 <b>Шинэ захиалга #${id}</b>`,
      `Бүтээгдэхүүн: ${escapeHtml(order.product)} × ${order.quantity}`,
      `Үнэ: ${formatPrice(order.total)} (хүргэлтээр төлнө)`,
      `Нэр: ${escapeHtml(order.name || '—')}`,
      `Утас: ${escapeHtml(order.phone)}`,
      `Хаяг: ${escapeHtml(order.address)}`,
      `Цаг: ${ubTime(order.createdAt)}`,
      `PSID: ${escapeHtml(order.psid)}`,
    ].join('\n'),
  );
  return order;
}

/** Vercel Cron-оос дуудагдана: хугацаа нь болсон сануулгуудыг илгээнэ. */
export async function runFollowups(deps) {
  const { store, messenger, brain } = deps;
  const now = deps.now();
  const opts = { delaysMin: cfg.followupDelaysMin, windowMs: cfg.followupWindowMs };
  const due = await store.dueFollowups(now, 50);
  let sent = 0;

  for (const psid of due) {
    if (!(await store.acquireLock(psid, 55))) {
      await store.scheduleFollowup(psid, now + 5 * 60000); // яриа явагдаж байна — дараа нь
      continue;
    }
    try {
      await store.unscheduleFollowup(psid);
      const state = await store.getState(psid);
      if (!shouldFollowUp(state, now, opts)) continue;

      const n = state.followupsSent;
      const hours = Math.max(1, Math.round((now - state.lastUserAt) / 3600000));
      let text;
      try {
        text = await brain.followup(state, n, hours);
      } catch (err) {
        console.error('[followup] AI алдаа', err);
        text = followupTemplate(n);
      }
      if (await messenger.sendText(psid, text, 'UPDATE')) sent += 1;

      state.followupsSent = n + 1;
      pushHistory(state, 'assistant', text, cfg.historyLimit);
      if (state.followupsSent < opts.delaysMin.length) {
        const at = state.lastUserAt + opts.delaysMin[state.followupsSent] * 60000;
        if (at - state.lastUserAt < opts.windowMs) await store.scheduleFollowup(psid, at);
      }
      await store.saveState(psid, state);
    } finally {
      await store.releaseLock(psid);
    }
  }
  return { due: due.length, sent };
}
