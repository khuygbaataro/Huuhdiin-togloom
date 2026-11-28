// Facebook Messenger webhook: https://<таны-домэйн>/api/webhook
import { waitUntil } from '@vercel/functions';
import { cfg } from '../lib/config.js';
import { verifySignature } from '../lib/signature.js';
import { getDeps } from '../lib/deps.js';
import { processWebhook } from '../lib/bot.js';

// Meta webhook-ийг баталгаажуулах (App → Webhooks → Verify and save)
export async function GET(request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  if (mode === 'subscribe' && cfg.verifyToken && token === cfg.verifyToken) {
    return new Response(challenge, { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

// Ирж буй мессежүүд
export async function POST(request) {
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get('x-hub-signature-256'), cfg.appSecret)) {
    return new Response('Invalid signature', { status: 401 });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }
  if (body.object !== 'page') return new Response('Not a page event', { status: 404 });

  // Meta-д шууд 200 буцааж, AI-н боловсруулалтыг ард нь үргэлжлүүлнэ.
  waitUntil(processWebhook(body, getDeps()).catch((err) => console.error('[webhook] алдаа', err)));
  return new Response('EVENT_RECEIVED', { status: 200 });
}
