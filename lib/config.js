// Бүх тохиргоо орчны хувьсагчаас (Vercel → Settings → Environment Variables) уншигдана.
// Getter ашигласан тул тест болон локал скрипт env-ээ дараа нь тохируулсан ч ажиллана.
export const cfg = {
  // Facebook / Messenger
  get pageAccessToken() { return process.env.FB_PAGE_ACCESS_TOKEN; },
  get verifyToken() { return process.env.FB_VERIFY_TOKEN; },
  get appSecret() { return process.env.FB_APP_SECRET; },
  get appId() { return process.env.FB_APP_ID; },
  get graphVersion() { return process.env.GRAPH_API_VERSION || 'v23.0'; },

  // OpenAI
  get openaiKey() { return process.env.OPENAI_API_KEY; },
  get openaiModel() { return process.env.OPENAI_MODEL || 'gpt-6.1-terra'; },

  // Telegram (захиалгын мэдэгдэл)
  get telegramToken() { return process.env.TELEGRAM_BOT_TOKEN; },
  get telegramChatId() { return process.env.TELEGRAM_CHAT_ID; },

  // Vercel Cron хамгаалалт
  get cronSecret() { return process.env.CRON_SECRET; },

  // Сануулга: хэрэглэгчийн СҮҮЛИЙН мессежээс хойш хэдэн минутын дараа илгээх.
  // Meta зөвхөн 24 цагийн дотор зөвшөөрдөг тул 23 цаг 30 минутаас хэтрүүлэхгүй.
  followupDelaysMin: [60, 20 * 60],
  followupWindowMs: (23 * 60 + 30) * 60 * 1000,

  // Админ Page Inbox-оос гараар хариулбал бот энэ хугацаанд тухайн хүнд хариулахгүй.
  humanPauseHours: 12,

  // OpenAI-д дамжуулах өмнөх мессежийн тоо
  historyLimit: 24,

  // Хэрэглэгч дараалан хэд хэдэн мессеж бичвэл нэгтгэж хариулах хүлээлт (мс)
  debounceMs: 1500,
};
