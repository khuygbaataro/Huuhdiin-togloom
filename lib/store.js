// Хадгалалт: Vercel дээр Upstash Redis, локал туршилт/тестэд санах ой.
import { Redis } from '@upstash/redis';

const P = 'srb:'; // түлхүүрийн угтвар
const STATE_TTL = 60 * 60 * 24 * 90; // 90 хоног
const ORDER_TTL = 60 * 60 * 24 * 365; // 1 жил
// PSID нь урт тоо тул Redis-ээс тоо болж уншигдахгүйн тулд угтвар залгана.
const member = (psid) => `u:${psid}`;
const fromMember = (m) => String(m).slice(2);

export function createStore() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) return createRedisStore(new Redis({ url, token }));
  console.warn('[store] Redis тохируулаагүй — санах ойд хадгалж байна (зөвхөн локал туршилтад).');
  return createMemoryStore();
}

export function createRedisStore(r) {
  return {
    getState: (psid) => r.get(`${P}state:${psid}`),
    saveState: (psid, state) => r.set(`${P}state:${psid}`, state, { ex: STATE_TTL }),

    pushPending: (psid, item) => r.rpush(`${P}pending:${psid}`, item),
    async drainPending(psid) {
      const res = await r.lpop(`${P}pending:${psid}`, 100);
      return Array.isArray(res) ? res : res ? [res] : [];
    },
    pendingCount: (psid) => r.llen(`${P}pending:${psid}`),

    async acquireLock(psid, ttlSec) {
      return (await r.set(`${P}lock:${psid}`, 'locked', { nx: true, ex: ttlSec })) === 'OK';
    },
    releaseLock: (psid) => r.del(`${P}lock:${psid}`),

    // Meta нэг мессежийг дахин илгээх тохиолдолд давхар хариулахгүй
    async markProcessed(mid) {
      return (await r.set(`${P}mid:${mid}`, 'seen', { nx: true, ex: 60 * 60 * 48 })) === 'OK';
    },

    scheduleFollowup: (psid, at) => r.zadd(`${P}followups`, { score: at, member: member(psid) }),
    unscheduleFollowup: (psid) => r.zrem(`${P}followups`, member(psid)),
    async dueFollowups(now, limit = 50) {
      const res = await r.zrange(`${P}followups`, 0, now, { byScore: true, offset: 0, count: limit });
      return res.map(fromMember);
    },

    nextOrderId: () => r.incr(`${P}order_seq`),
    async saveOrder(order) {
      // Нууцлалын бодлогын дагуу захиалга 1 жилийн дараа автоматаар устна
      await r.set(`${P}order:${order.id}`, order, { ex: ORDER_TTL });
      await r.lpush(`${P}orders`, `order:${order.id}`);
    },

    // "Мэдээлэл устга" хүсэлт: хэрэглэгчийн бүх хувийн мэдээллийг устгана
    async deleteUser(psid, orderIds = []) {
      await r.del(`${P}state:${psid}`, `${P}pending:${psid}`, ...orderIds.map((id) => `${P}order:${id}`));
      await r.zrem(`${P}followups`, member(psid));
    },
  };
}

export function createMemoryStore() {
  const states = new Map();
  const pending = new Map();
  const locks = new Set();
  const mids = new Set();
  const followups = new Map();
  const orders = [];
  let seq = 0;

  return {
    _orders: orders,
    _followups: followups,
    async getState(psid) { return states.has(psid) ? structuredClone(states.get(psid)) : null; },
    async saveState(psid, state) { states.set(psid, structuredClone(state)); },

    async pushPending(psid, item) {
      if (!pending.has(psid)) pending.set(psid, []);
      pending.get(psid).push(item);
    },
    async drainPending(psid) {
      const items = pending.get(psid) || [];
      pending.set(psid, []);
      return items;
    },
    async pendingCount(psid) { return (pending.get(psid) || []).length; },

    async acquireLock(psid) {
      if (locks.has(psid)) return false;
      locks.add(psid);
      return true;
    },
    async releaseLock(psid) { locks.delete(psid); },

    async markProcessed(mid) {
      if (mids.has(mid)) return false;
      mids.add(mid);
      return true;
    },

    async scheduleFollowup(psid, at) { followups.set(psid, at); },
    async unscheduleFollowup(psid) { followups.delete(psid); },
    async dueFollowups(now, limit = 50) {
      return [...followups.entries()].filter(([, at]) => at <= now).slice(0, limit).map(([p]) => p);
    },

    async nextOrderId() { return ++seq; },
    async saveOrder(order) { orders.push(order); },
    async deleteUser(psid, orderIds = []) {
      states.delete(psid);
      pending.delete(psid);
      followups.delete(psid);
      for (let i = orders.length - 1; i >= 0; i--) if (orderIds.includes(orders[i].id)) orders.splice(i, 1);
    },
  };
}
