// Vercel Cron (vercel.json) 10 минут тутам дуудна: 24 цагийн доторх сануулгуудыг илгээнэ.
import { cfg } from '../lib/config.js';
import { getDeps } from '../lib/deps.js';
import { runFollowups } from '../lib/bot.js';

export async function GET(request) {
  if (!cfg.cronSecret || request.headers.get('authorization') !== `Bearer ${cfg.cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  const result = await runFollowups(getDeps());
  return Response.json(result);
}
