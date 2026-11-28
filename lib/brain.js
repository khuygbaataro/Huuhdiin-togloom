// OpenAI-тай харилцах хэсэг: ирсэн мессежийг уншиж, бүтэцтэй (JSON) шийдвэр буцаана.
import OpenAI from 'openai';
import { STAGES } from './flow.js';
import { buildSystemPrompt, buildFollowupPrompt } from './prompt.js';

const DECISION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'messages', 'send_product_image', 'next_stage', 'phone', 'address',
    'customer_name', 'quantity', 'order_confirmed', 'wants_human', 'declined',
  ],
  properties: {
    messages: { type: 'array', items: { type: 'string' }, description: 'Хэрэглэгчид илгээх 1–3 мессеж (кирилл)' },
    send_product_image: { type: 'boolean' },
    next_stage: { type: 'string', enum: STAGES },
    phone: { type: ['string', 'null'], description: 'Хэрэглэгч энэ удаа өгсөн утасны дугаар' },
    address: { type: ['string', 'null'], description: 'Хэрэглэгч энэ удаа өгсөн хүргэлтийн хаяг' },
    customer_name: { type: ['string', 'null'] },
    quantity: { type: ['integer', 'null'] },
    order_confirmed: { type: 'boolean' },
    wants_human: { type: 'boolean' },
    declined: { type: 'boolean' },
  },
};

const FOLLOWUP_TEMPLATES = [
  'Сайн байна уу 😊 STEAM Robotics багцын талаар асуух зүйл байвал хэлээрэй. Захиалах бол утасны дугаараа үлдээхэд л болно — төлбөрөө хүргэлтээр хүлээн авахдаа төлнө.',
  'Хүүхдэдээ дэлгэцийн оронд гараараа бүтээх сонирхолтой ажил бэлэглэмээр байвал энэ багц яг тохирно. Захиалгаа өгөх үү?',
];

export function followupTemplate(n) {
  return FOLLOWUP_TEMPLATES[Math.min(n, FOLLOWUP_TEMPLATES.length - 1)];
}

export function createBrain({ apiKey, model }) {
  if (!apiKey) throw new Error('OPENAI_API_KEY тохируулаагүй байна');
  const client = new OpenAI({ apiKey });

  return {
    async decide(state, userTexts) {
      const input = [
        ...state.history.map((h) => ({ role: h.role, content: h.content })),
        { role: 'user', content: userTexts.join('\n') },
      ];
      const res = await client.responses.create({
        model,
        instructions: buildSystemPrompt(state),
        input,
        text: {
          format: { type: 'json_schema', name: 'sales_decision', schema: DECISION_SCHEMA, strict: true },
        },
      });
      return JSON.parse(res.output_text);
    },

    async followup(state, n, hoursSince) {
      const res = await client.responses.create({
        model,
        instructions: buildFollowupPrompt(state, n, hoursSince),
        input: state.history.length
          ? state.history.map((h) => ({ role: h.role, content: h.content }))
          : 'Сануулга бич.',
      });
      const text = (res.output_text || '').trim();
      return text || followupTemplate(n);
    },
  };
}
