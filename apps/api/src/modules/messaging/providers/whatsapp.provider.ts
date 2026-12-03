import { Logger } from '../../../lib/logger.js';
import type { WhatsappCryptoService } from '../../whatsapp/whatsapp-crypto.service.js';
import { MessageProvider, type MessageToSend } from './message.provider.js';
import env from '../../../config/env.js';
import { WHATSAPP_TEMPLATES } from './whatsapp-templates.js';

/** `accessToken: null` é o número do Competa (teste de 14 dias): o token vem do env. */
export type WhatsappSender = {
  readonly phoneNumberId: string;
  readonly accessToken: string | null;
};

/** De onde sai o remetente da Contabilidade. Vem de quem monta o provider (`MessagesRepo`),
 *  para que ele não precise alcançar repositório nenhum por conta própria. */
export type WhatsappIntegrations = {
  byTenant(tenantId: string): Promise<WhatsappSender | undefined>;
  byRequest(requestId: string): Promise<WhatsappSender | undefined>;
};

interface MetaSendResponse {
  messages?: Array<{ id?: string }>;
  error?: { message?: string };
}

/** Telefone no formato da Cloud API (país + DDD + número, só dígitos). O cadastro guarda
 *  sem o 55 (a máscara da web vai até 11 dígitos), então quem tem até 11 dígitos ganha o
 *  código do país. Olhar só o prefixo `55` confundia o DDD 55 (Santa Maria/RS) com o país:
 *  `55991234567` saía como DDD 99. */
export const normalizePhone = (phone: string): string => {
  const numbers = phone.replace(/\D/g, '');
  return numbers.length <= 11 ? `55${numbers}` : numbers;
};

export class WhatsappProvider extends MessageProvider {
  override readonly channel = 'whatsapp';
  private readonly logger = new Logger(WhatsappProvider.name);

  constructor(
    private readonly crypto: WhatsappCryptoService,
    private readonly integrations: WhatsappIntegrations,
  ) {
    super();
  }

  async send(message: MessageToSend): Promise<string | undefined | void> {
    let sender;

    if (message.tenantId) {
      sender = await this.integrations.byTenant(message.tenantId);
    } else if (message.requestId) {
      sender = await this.integrations.byRequest(message.requestId);
    } else {
      throw new Error(
        'WhatsappProvider exige requestId ou tenantId para identificar a Contabilidade (tenant).',
      );
    }

    if (!sender) {
      throw new Error('A Contabilidade não tem número de WhatsApp disponível.');
    }

    const template = message.purpose ? WHATSAPP_TEMPLATES[message.purpose] : undefined;
    if (!template) {
      throw new Error(`Nenhum template WhatsApp mapeado para o propósito: ${message.purpose}`);
    }

    const token = sender.accessToken
      ? this.crypto.decrypt(sender.accessToken)
      : env.WHATSAPP_SHARED_ACCESS_TOKEN!;

    const payload = {
      messaging_product: 'whatsapp',
      to: normalizePhone(message.recipient),
      type: 'template',
      template: {
        name: template.name,
        language: { code: 'pt_BR' },
        components: [
          {
            type: 'body',
            parameters: template
              .params(message.senderName ?? 'Competa', message.templateVars)
              .map((text) => ({ type: 'text', text })),
          },
        ],
      },
    };

    const url = `https://graph.facebook.com/${env.META_GRAPH_VERSION}/${sender.phoneNumberId}/messages`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await response.json()) as MetaSendResponse;

    if (!response.ok) {
      this.logger.error('Falha na API do Meta:', data);
      throw new Error(data.error?.message || 'Erro desconhecido na API do WhatsApp');
    }

    return data.messages?.[0]?.id;
  }
}
