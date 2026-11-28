// Локал туршилт: Messenger-гүйгээр терминал дээр ботой ярилцана.
// Ажиллуулах: npm run chat   (.env файлд OPENAI_API_KEY байх шаардлагатай)
// Тушаал: /state — төлөв харах, /followup — сануулга туршиж үзэх, /reset — шинээр эхлэх, /exit — гарах
import fs from 'node:fs';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

// .env-ийг энгийнээр уншина
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]] && m[2]) process.env[m[1]] = m[2];
  }
}
// Локал туршилтад Redis ашиглахгүй
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.KV_REST_API_URL;

const { cfg } = await import('../lib/config.js');
const { createMemoryStore } = await import('../lib/store.js');
const { createBrain } = await import('../lib/brain.js');
const { handleBatch, runFollowups } = await import('../lib/bot.js');

let clock = Date.now();
const deps = {
  store: createMemoryStore(),
  brain: createBrain({ apiKey: cfg.openaiKey, model: cfg.openaiModel }),
  messenger: {
    async sendText(_p, text, type) { console.log(`\x1b[36mБот${type === 'UPDATE' ? ' (сануулга)' : ''}:\x1b[0m ${text}`); return true; },
    async sendImage(_p, url) { console.log(`\x1b[36mБот [зураг]:\x1b[0m ${url}`); return true; },
    async senderAction() { return true; },
    async getProfile() { return null; },
  },
  telegram: { async notify(html) { console.log(`\x1b[33m[Telegram]\x1b[0m\n${html}`); return true; } },
  now: () => clock,
};

const PSID = 'local-test';
const rl = readline.createInterface({ input, output });
console.log(`Model: ${cfg.openaiModel}. Бичиж эхлээрэй (/state, /followup, /reset, /exit)\n`);

while (true) {
  const text = (await rl.question('\x1b[32mТа:\x1b[0m ')).trim();
  if (!text) continue;
  if (text === '/exit') break;
  if (text === '/state') {
    const s = await deps.store.getState(PSID);
    console.log(s ? { ...s, history: `${s.history.length} мессеж` } : 'хоосон');
    continue;
  }
  if (text === '/reset') {
    deps.store = createMemoryStore();
    console.log('Шинээр эхэллээ.');
    continue;
  }
  if (text === '/followup') {
    const s = await deps.store.getState(PSID);
    const delays = cfg.followupDelaysMin;
    const next = s ? delays[Math.min(s.followupsSent, delays.length - 1)] : delays[0];
    clock += next * 60000 + 1000; // цагийг урагшлуулна
    const r = await runFollowups(deps);
    if (!r.sent) console.log('(Сануулга явуулах нөхцөл хангагдаагүй)');
    continue;
  }
  clock = Date.now() > clock ? Date.now() : clock + 1000;
  try {
    await handleBatch(PSID, [{ text }], deps);
  } catch (err) {
    console.error('Алдаа:', err.message);
  }
}
rl.close();
