// Messenger-ийн "Эхлэх" (Get Started) товч болон угтах текстийг тохируулна. Нэг удаа ажиллуулахад хангалттай.
// Ажиллуулах: npm run setup:messenger   (.env-д FB_PAGE_ACCESS_TOKEN байх ёстой)
import fs from 'node:fs';

if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]] && m[2]) process.env[m[1]] = m[2];
  }
}

const token = process.env.FB_PAGE_ACCESS_TOKEN;
const version = process.env.GRAPH_API_VERSION || 'v23.0';
if (!token) {
  console.error('FB_PAGE_ACCESS_TOKEN алга');
  process.exit(1);
}

const res = await fetch(`https://graph.facebook.com/${version}/me/messenger_profile?access_token=${encodeURIComponent(token)}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    get_started: { payload: 'GET_STARTED' },
    greeting: [
      {
        locale: 'default',
        text: 'Сайн байна уу! Хүүхдийн логик, инженер сэтгэлгээг хөгжүүлэх STEAM Robotics багцын талаар асуух зүйлээ бичээрэй 😊',
      },
    ],
  }),
});
console.log(res.status, await res.text());
