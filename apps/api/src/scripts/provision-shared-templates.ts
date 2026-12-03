import env from '../config/env.js';
import { ensureTemplates } from '../modules/messaging/providers/meta-onboarding.js';

if (!env.WHATSAPP_SHARED_WABA_ID || !env.WHATSAPP_SHARED_ACCESS_TOKEN) {
  console.error('defina WHATSAPP_SHARED_WABA_ID e WHATSAPP_SHARED_ACCESS_TOKEN');
  process.exit(1);
}

await ensureTemplates(env.WHATSAPP_SHARED_WABA_ID, env.WHATSAPP_SHARED_ACCESS_TOKEN);
console.log('Modelos de mensagem enviados para aprovação (os já existentes foram mantidos).');
