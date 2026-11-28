// Facebook Messenger Send API
const MAX = 1900;
// Ботын илгээсэн мессежийг echo дээр таньж, ажилтны гараар бичсэнээс ялгахад ашиглана.
export const BOT_METADATA = 'srb-bot';

function chunks(text) {
  const out = [];
  let rest = String(text);
  while (rest.length > MAX) {
    let cut = rest.lastIndexOf('\n', MAX);
    if (cut < MAX / 2) cut = rest.lastIndexOf(' ', MAX);
    if (cut < MAX / 2) cut = MAX;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) out.push(rest);
  return out;
}

export function createMessenger({ token, version }) {
  const base = `https://graph.facebook.com/${version}`;

  async function send(body) {
    const res = await fetch(`${base}/me/messages?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.text();
      console.error('[messenger] илгээж чадсангүй', res.status, err);
      return false;
    }
    return true;
  }

  return {
    // messagingType: 'RESPONSE' — хэрэглэгчийн мессежид хариулах, 'UPDATE' — 24 цагийн доторх сануулга
    async sendText(psid, text, messagingType = 'RESPONSE') {
      let ok = true;
      for (const part of chunks(text)) {
        ok = (await send({ recipient: { id: psid }, messaging_type: messagingType, message: { text: part, metadata: BOT_METADATA } })) && ok;
      }
      return ok;
    },
    sendImage(psid, url, messagingType = 'RESPONSE') {
      return send({
        recipient: { id: psid },
        messaging_type: messagingType,
        message: { attachment: { type: 'image', payload: { url, is_reusable: true } }, metadata: BOT_METADATA },
      });
    },
    senderAction(psid, action) {
      return send({ recipient: { id: psid }, sender_action: action });
    },
    async getProfile(psid) {
      try {
        const res = await fetch(`${base}/${psid}?fields=first_name,last_name&access_token=${encodeURIComponent(token)}`);
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    },
  };
}
