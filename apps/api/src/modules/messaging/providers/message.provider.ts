import type { TemplateVars } from './whatsapp-templates.js';

export type MessageToSend = {
  requestId?: string;
  tenantId?: string;
  purpose?: string;
  recipient: string;
  subject: string;
  body: string;
  senderName?: string;
  /** Logo do escritório. Só vem preenchido quando o plano tem a capability `branding`. */
  brandLogoUrl?: string | null;
  /** Variáveis do modelo de WhatsApp; email e push ignoram. */
  templateVars?: TemplateVars;
};

/** Provedor de canal (regra 10: API externa só aqui dentro). `send` lança em falha;
 *  quem chama registra a linha `failed` — nunca propaga para o fluxo de negócio. */
export abstract class MessageProvider {
  readonly channel: string = 'email';

  abstract send(message: MessageToSend): Promise<string | undefined | void>;
}
