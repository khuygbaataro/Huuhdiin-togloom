# STEAM Robotics — Messenger борлуулалтын бот

Facebook Messenger-ээр ирсэн мессежийг уншиж, **мэндчилгээнээс эхлээд захиалга (утас + хаяг) авах хүртэл** яриаг хөтөлдөг бот. Ажиллах орчин: Vercel, AI: OpenAI. Шинэ захиалга Telegram руу шууд мэдэгдэнэ.

## Хэрхэн ажилладаг вэ

```
Messenger → /api/webhook (Vercel) → Redis дараалал → OpenAI (JSON шийдвэр)
          → сервер шалгана (утас/хаяг/баталгаажуулалт) → Messenger хариулт
                                                     → захиалга → Redis + Telegram
Vercel Cron (10 мин тутам) → /api/cron → 24 цагийн доторх сануулга (1 цаг, 20 цагийн дараа)
```

**Борлуулалтын шатууд:** мэндчилгээ → бүтээгдэхүүний мэдээлэл → худалдан авах сэдэл → "Захиалах уу?" → утас → хаяг → баталгаажуулалт → дууссан.

- Урсгалаас гадуурх асуулт ирвэл бот хариулаад, зогссон шатнаасаа үргэлжлүүлнэ.
- Мэдээллийн санд байхгүй асуултыг нэг өгүүлбэрээр, үнэнээр нь хаагаад ("ажилтан утсаар тодруулна") шууд борлуулалт руу буцна.
- Утасны дугаар, хаяг байхгүй бол, эсвэл хэрэглэгч хураангуйг "зөв" гэж баталгаажуулаагүй бол захиалга **үүсэхгүй**. Үүнийг AI бус сервер өөрөө шалгадаг.
- Хэрэглэгч дараалан хэд хэдэн мессеж бичвэл бот тэдгээрийг нэгтгээд нэг удаа хариулна.
- Админ Page Inbox-оос гараар хариулбал бот тухайн хүнд 12 цаг хариулахгүй.
- Гомдол гаргах эсвэл хүнтэй ярихыг хүссэн хүнд 80909252 дугаарыг өгч, Telegram руу мэдэгдэнэ.

## Файлууд

| Файл | Үүрэг |
|---|---|
| `knowledge/knowledge.js` | **Мэдээллийн сан**: үнэ, давуу тал, хүргэлт, урамшуулал, зураг. Ихэвчлэн зөвхөн үүнийг засна |
| `lib/prompt.js` | Борлуулагчийн дүрэм, шатуудын заавар |
| `lib/flow.js` | Шат шалгах, утасны дугаар таних логик |
| `lib/bot.js` | Webhook боловсруулах, захиалга, сануулга |
| `api/webhook.js`, `api/cron.js` | Vercel endpoint-ууд |

## Тохируулах алхмууд

### 1. Vercel руу байршуулах
GitHub-д push хийгээд Vercel дээр Import хийнэ, эсвэл `npx vercel --prod` ажиллуулна.

### 2. Redis (Upstash) холбох
Vercel → Project → **Storage** → Marketplace → **Upstash Redis** → Connect. Хувьсагчид автоматаар нэмэгдэнэ.

### 3. Орчны хувьсагчид
Vercel → Settings → Environment Variables (жишээг `.env.example`-с харна уу):

| Нэр | Хаанаас авах |
|---|---|
| `FB_PAGE_ACCESS_TOKEN` | Meta App → Messenger → Settings → Page-ээ холбоод Generate token |
| `FB_VERIFY_TOKEN` | Өөрөө сонгосон дурын нууц үг |
| `FB_APP_SECRET`, `FB_APP_ID` | Meta App → Settings → Basic |
| `OPENAI_API_KEY` | platform.openai.com → API keys |
| `OPENAI_MODEL` | `gpt-6.1-terra` (солих бол энд) |
| `TELEGRAM_BOT_TOKEN` | Telegram дээр @BotFather → /newbot |
| `TELEGRAM_CHAT_ID` | Ботоо группдээ нэмээд `https://api.telegram.org/bot<TOKEN>/getUpdates`-ээс `chat.id` |
| `CRON_SECRET` | Урт санамсаргүй тэмдэгт мөр (Vercel Cron автоматаар ашиглана) |

Хувьсагч нэмсний дараа **Redeploy** хийнэ.

### 4. Meta webhook холбох
Meta App → Messenger → Webhooks:
- Callback URL: `https://<таны-домэйн>/api/webhook`
- Verify token: `FB_VERIFY_TOKEN`-тэй ижил
- Subscribe хийх талбарууд: **messages, messaging_postbacks, message_echoes**

Апп "Development" горимд байхад зөвхөн апп-ын админ, тестерүүдэд хариулна. Олон нийтэд ажиллуулахын тулд App Review-ээр **pages_messaging** эрхийг баталгаажуулж, Live горимд шилжүүлнэ.

### 5. Нууцлалын бодлого (App Review-д заавал)
Meta App → App settings → Basic хэсэгт:
- **Privacy Policy URL**: `https://huudiintogloom.vercel.app/privacy`
- **User data deletion** → "Data deletion instructions URL": `https://huudiintogloom.vercel.app/data-deletion`

Хуудаснууд `public/` хавтсанд байгаа. Хэрэглэгч Messenger-ээр "Мэдээлэл устга" гэж бичвэл бот түүний яриа, утас, хаяг, захиалгын бүртгэлийг шууд устгаж, Telegram руу мэдэгдэнэ. Захиалгын мэдээлэл 1 жилийн дараа, ярианы түүх 90 хоногийн дараа автоматаар устна.

### 6. "Эхлэх" товч (заавал биш)
```powershell
npm run setup:messenger
```

## Локалд турших (Messenger-гүйгээр)

`.env.example`-г `.env` нэрээр хуулж, `OPENAI_API_KEY`-ээ бичээд:
```powershell
npm install
```
```powershell
npm run chat
```
Терминал дээр жинхэнэ хэрэглэгч шиг (латинаар ч болно) бичиж туршина. Тушаалууд: `/state` төлөвийг харуулна, `/followup` сануулгыг туршина, `/reset` шинээр эхлүүлнэ.

Тест ажиллуулах:
```powershell
npm test
```

## Мэдээлэл нэмэх
`knowledge/knowledge.js`-г засаад redeploy хийнэ:
- `product.images`: зургийн холбоос (бот бүтээгдэхүүний мэдээлэл өгөх үед илгээнэ)
- `ordering.deliveryDetails`: хүргэлтийн үнэ, хугацаа, бүс
- `promotions`: бодит урамшуулал (хоосон бол бот урамшуулал ярихгүй)

## Захиалгыг харах
Захиалга бүр Telegram руу очихоос гадна Redis-д `srb:order:<дугаар>` түлхүүрээр хадгалагдана (Upstash Console → Data Browser).
