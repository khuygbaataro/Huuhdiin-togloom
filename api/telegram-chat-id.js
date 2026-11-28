// TELEGRAM_CHAT_ID олоход туслах хуудас (зөвхөн админд).
//   1) Группдээ  /start@<ботын_нэр>  гэж бичнэ
//   2) Нээнэ:   https://<домэйн>/api/telegram-chat-id?key=<CRON_SECRET>
//   3) Шалгах:  ...&test=<chat_id>  — тухайн чат руу туршилтын мессеж илгээнэ
import { cfg } from '../lib/config.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export function collectChats(updates) {
  const chats = new Map();
  for (const u of updates) {
    const msg = u.message || u.edited_message || u.channel_post || u.my_chat_member || u.chat_member;
    const chat = msg?.chat;
    if (!chat) continue;
    const entry = { id: chat.id, title: chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(' '), type: chat.type };
    if (u.message?.migrate_to_chat_id) entry.migrated_to = u.message.migrate_to_chat_id;
    chats.set(chat.id, { ...chats.get(chat.id), ...entry });
  }
  return [...chats.values()];
}

export async function GET(request) {
  const url = new URL(request.url);
  if (!cfg.cronSecret || url.searchParams.get('key') !== cfg.cronSecret) {
    return json({ error: 'key буруу. ?key=<CRON_SECRET> гэж нэмнэ үү.' }, 401);
  }
  if (!cfg.telegramToken) return json({ error: 'TELEGRAM_BOT_TOKEN Vercel env-д алга.' }, 500);
  const api = `https://api.telegram.org/bot${cfg.telegramToken}`;

  const testId = url.searchParams.get('test');
  if (testId) {
    const res = await fetch(`${api}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: testId, text: '✅ Туршилт: захиалгын мэдэгдэл энэ чат руу ирнэ.' }),
    });
    const data = await res.json();
    return json(data.ok
      ? { ok: true, message: `Илгээлээ. Vercel env-д TELEGRAM_CHAT_ID=${testId} гэж оруулаад Redeploy хийнэ үү.` }
      : { ok: false, error: data.description });
  }

  const res = await fetch(`${api}/getUpdates?allowed_updates=${encodeURIComponent('["message","my_chat_member","channel_post"]')}`);
  const data = await res.json();
  if (!data.ok) return json({ error: data.description }, 502);

  const chats = collectChats(data.result || []);
  return json({
    chats,
    hint: chats.length
      ? 'Группийнхаа "id"-г (хасах тэмдэгтэй нь) хуулж TELEGRAM_CHAT_ID-д оруулна. migrated_to байвал түүнийг ашиглана. Шалгах: &test=<id>'
      : 'Шинэ мессеж алга. Группдээ /start@ботын_нэр гэж бичээд энэ хуудсыг refresh хийнэ үү.',
  });
}
