// Production орчны хамаарлууд (нэг удаа үүсгэж дахин ашиглана)
import { cfg } from './config.js';
import { createStore } from './store.js';
import { createMessenger } from './messenger.js';
import { createTelegram } from './telegram.js';
import { createBrain } from './brain.js';

let deps;
export function getDeps() {
  if (!deps) {
    deps = {
      store: createStore(),
      messenger: createMessenger({ token: cfg.pageAccessToken, version: cfg.graphVersion }),
      telegram: createTelegram({ token: cfg.telegramToken, chatId: cfg.telegramChatId }),
      brain: createBrain({ apiKey: cfg.openaiKey, model: cfg.openaiModel }),
      now: () => Date.now(),
    };
  }
  return deps;
}
