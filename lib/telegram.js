// Шинэ захиалга, хүнтэй ярих хүсэлтийг Telegram руу мэдэгдэнэ.
export const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function createTelegram({ token, chatId }) {
  return {
    async notify(html) {
      if (!token || !chatId) {
        console.warn('[telegram] тохируулаагүй — мэдэгдлийг лог руу бичлээ:\n' + html);
        return false;
      }
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true }),
      });
      if (!res.ok) {
        console.error('[telegram] илгээж чадсангүй', res.status, await res.text());
        return false;
      }
      return true;
    },
  };
}

export function ubTime(ms) {
  return new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Ulaanbaatar' });
}
