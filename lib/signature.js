import crypto from 'node:crypto';

// Meta-гийн X-Hub-Signature-256 толгойг шалгана — хуурамч хүсэлтээс хамгаална.
export function verifySignature(rawBody, header, appSecret) {
  if (!appSecret) {
    console.warn('[signature] FB_APP_SECRET тохируулаагүй — гарын үсэг шалгахгүй байна!');
    return true;
  }
  if (!header || !header.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  const given = header.slice('sha256='.length);
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(expected, 'hex'));
}
