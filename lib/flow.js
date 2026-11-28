// Борлуулалтын урсгалын цэвэр логик (сүлжээ, AI-гүй) — тестлэхэд хялбар.
// AI нь "дараагийн шат"-ыг санал болгоно, харин энд сервер шалгаж баталгаажуулна:
// утас + хаяггүйгээр захиалга үүсэхгүй, баталгаажуулалтгүйгээр "done" болохгүй.

import { knowledge } from '../knowledge/knowledge.js';

export const STAGES = ['greeting', 'info', 'motivation', 'close', 'phone', 'address', 'confirm', 'done'];

export function newState(psid, now) {
  return {
    psid,
    stage: 'greeting',
    history: [],
    phone: null,
    address: null,
    name: null,
    quantity: 1,
    lastUserAt: now,
    followupsSent: 0,
    declines: 0,
    pausedUntil: 0,
    imageSent: false,
    orders: [],
    createdAt: now,
  };
}

// Монгол гар утасны дугаар: 8 оронтой, 5-9-өөр эхэлнэ. +976 угтварыг хасна.
export function normalizePhone(input) {
  if (!input) return null;
  let digits = String(input).replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('976')) digits = digits.slice(3);
  return /^[5-9]\d{7}$/.test(digits) ? digits : null;
}

// AI дугаарыг алгасвал хэрэглэгчийн текстээс өөрөө олно.
export function extractPhone(text) {
  const compact = String(text || '').replace(/(?<=\d)[\s-](?=\d)/g, '');
  const m = compact.match(/(?<!\d)(?:\+?976)?([5-9]\d{7})(?!\d)/);
  return m ? m[1] : null;
}

export function formatPrice(n) {
  return `${Number(n).toLocaleString('en-US')}₮`;
}

const MAX_BUBBLES = 3;
const MAX_CHARS = 1900; // Messenger-ийн хязгаар 2000

// Хэрэглэгч хэлсэн зүйлээр шат ахиулсан ч дутуу мэдээлэлтэй бол буцааж засна.
function guardStage(next, prevStage, s) {
  if (next === 'done' && prevStage !== 'done') next = 'confirm';
  if (next === 'confirm' || next === 'address') {
    if (!s.phone) return 'phone';
    if (next === 'confirm' && !s.address) return 'address';
  }
  return next;
}

/**
 * AI-н шийдвэрийг хэрэглэж, шинэ төлөв болон гүйцэтгэх үйлдлүүдийг буцаана.
 * actions: {type:'text', text} | {type:'image', url} | {type:'order'} | {type:'human'}
 */
export function applyDecision(state, decision, userText, now) {
  const s = structuredClone(state);
  const prevStage = state.stage;
  const actions = [];

  // --- Цуглуулсан мэдээлэл ---
  const phone = normalizePhone(decision.phone) || extractPhone(userText);
  const badPhone = Boolean(decision.phone) && !normalizePhone(decision.phone) && !phone;
  if (phone) s.phone = phone;
  if (decision.address && decision.address.trim().length >= 6) s.address = decision.address.trim();
  if (decision.customer_name && decision.customer_name.trim()) s.name = decision.customer_name.trim();
  if (Number.isInteger(decision.quantity) && decision.quantity >= 1 && decision.quantity <= 20) {
    s.quantity = decision.quantity;
  }
  if (decision.declined) s.declines += 1;

  // --- Шат ---
  let next = STAGES.includes(decision.next_stage) ? decision.next_stage : s.stage;
  const orderReady = decision.order_confirmed && prevStage === 'confirm' && s.phone && s.address;
  if (orderReady) {
    next = 'done';
    actions.push({ type: 'order' });
  } else {
    next = guardStage(next, prevStage, s);
  }

  // --- Хариултын мессежүүд ---
  let messages = (Array.isArray(decision.messages) ? decision.messages : [])
    .map((m) => String(m || '').trim())
    .filter(Boolean)
    .slice(0, MAX_BUBBLES)
    .map((m) => (m.length > MAX_CHARS ? m.slice(0, MAX_CHARS) : m));

  if (badPhone && !s.phone) {
    // AI буруу дугаар хүлээн авсан бол хураангуй явуулахгүй, дахин асууна.
    messages = ['Утасны дугаар 8 оронтой байх ёстой юм байна. Дугаараа дахин бичээд өгөөрэй 🙏'];
    next = 'phone';
  }
  if (messages.length === 0) messages = [fallbackMessage(next)];

  messages.forEach((text, i) => {
    actions.push({ type: 'text', text });
    // Зургийг эхний мессежийн дараа нэг л удаа илгээнэ.
    if (i === 0 && decision.send_product_image && !s.imageSent && knowledge.product.images.length) {
      for (const url of knowledge.product.images.slice(0, 3)) actions.push({ type: 'image', url });
      s.imageSent = true;
    }
  });

  if (decision.wants_human) actions.push({ type: 'human' });

  s.stage = next;
  s.lastUserAt = now;
  return { state: s, actions, messages };
}

export function fallbackMessage(stage) {
  const p = knowledge.product;
  switch (stage) {
    case 'phone':
      return 'Захиалгаа баталгаажуулахын тулд утасны дугаараа бичээд өгөөрэй.';
    case 'address':
      return 'Хүргэлтийн хаягаа (дүүрэг, хороо, байр, тоот) бичээд өгөөрэй.';
    case 'done':
      return 'Баярлалаа! Өөр асуух зүйл байвал бичээрэй 😊';
    default:
      return `${p.name} — ${p.parts}, ${p.models}, ${p.age}. Үнэ ${formatPrice(p.price)}, төлбөрөө хүргэлтээр хүлээн авахдаа төлнө. Захиалах уу?`;
  }
}

// Сануулга илгээх эсэх
export function shouldFollowUp(state, now, { delaysMin, windowMs }) {
  if (!state) return false;
  if (state.stage === 'done') return false;
  if (state.declines >= 2) return false;
  if (state.pausedUntil && state.pausedUntil > now) return false;
  if (now - state.lastUserAt > windowMs) return false;
  return state.followupsSent < delaysMin.length;
}

export function pushHistory(state, role, content, limit) {
  if (!content) return;
  state.history.push({ role, content });
  if (state.history.length > limit) state.history = state.history.slice(-limit);
}
