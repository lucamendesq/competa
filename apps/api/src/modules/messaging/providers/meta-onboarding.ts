import { randomInt } from 'node:crypto';
import env from '../../../config/env.js';
import { WHATSAPP_TEMPLATES } from './whatsapp-templates.js';

export type SignupResult = {
  accessToken: string;
  displayPhoneNumber: string;
  status: 'active' | 'pending_template';
};

export type TemplatesState = 'ready' | 'pending' | 'rejected';

export type MetaOnboarding = {
  connect(input: { code: string; wabaId: string; phoneNumberId: string }): Promise<SignupResult>;
  templatesState(wabaId: string, accessToken: string): Promise<TemplatesState>;
};

type GraphInit = { method?: 'GET' | 'POST'; params?: Record<string, string>; body?: unknown };

const graph = async <T>(path: string, token: string | undefined, init: GraphInit = {}) => {
  const url = new URL(`https://graph.facebook.com/${env.META_GRAPH_VERSION}/${path}`);
  for (const [key, value] of Object.entries(init.params ?? {})) url.searchParams.set(key, value);

  const response = await fetch(url, {
    method: init.method ?? 'GET',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await response.json()) as T & { error?: { message?: string } };

  if (!response.ok)
    throw new Error(data.error?.message ?? `Meta Graph ${path}: ${response.status}`);
  return data;
};

const templateStatuses = async (wabaId: string, token: string) => {
  const { data } = await graph<{ data: { name: string; status: string }[] }>(
    `${wabaId}/message_templates`,
    token,
    { params: { fields: 'name,status', limit: '100' } },
  );
  return new Map(data.map((template) => [template.name, template.status]));
};

/** Cria no WABA os modelos que faltam. Idempotente: serve ao onboarding de cada
 *  Contabilidade e ao script do número compartilhado. */
export const ensureTemplates = async (wabaId: string, token: string) => {
  const existing = await templateStatuses(wabaId, token);

  for (const template of Object.values(WHATSAPP_TEMPLATES)) {
    if (existing.has(template.name)) continue;

    await graph(`${wabaId}/message_templates`, token, {
      method: 'POST',
      body: {
        name: template.name,
        language: 'pt_BR',
        category: 'UTILITY',
        components: [
          {
            type: 'BODY',
            text: template.body,
            ...(template.example.length ? { example: { body_text: [template.example] } } : {}),
          },
        ],
      },
    });
  }
};

const graphOnboarding: MetaOnboarding = {
  async connect({ code, wabaId, phoneNumberId }) {
    const { access_token: accessToken } = await graph<{ access_token: string }>(
      'oauth/access_token',
      undefined,
      { params: { client_id: env.META_APP_ID!, client_secret: env.META_APP_SECRET!, code } },
    );

    const phone = await graph<{ display_phone_number: string }>(phoneNumberId, accessToken, {
      params: { fields: 'display_phone_number' },
    });
    await graph(`${wabaId}/subscribed_apps`, accessToken, { method: 'POST' });
    await graph(`${phoneNumberId}/register`, accessToken, {
      method: 'POST',
      body: { messaging_product: 'whatsapp', pin: String(randomInt(100000, 1000000)) },
    });
    await ensureTemplates(wabaId, accessToken);

    return {
      accessToken,
      displayPhoneNumber: phone.display_phone_number,
      status: 'pending_template',
    };
  },

  async templatesState(wabaId, accessToken) {
    const statuses = await templateStatuses(wabaId, accessToken);
    const required = Object.values(WHATSAPP_TEMPLATES).map((template) => template.name);

    if (required.some((name) => statuses.get(name) === 'REJECTED')) return 'rejected';
    return required.every((name) => statuses.get(name) === 'APPROVED') ? 'ready' : 'pending';
  },
};

const mockOnboarding: MetaOnboarding = {
  async connect() {
    return {
      accessToken: 'mock_long_lived_token',
      displayPhoneNumber: '5511999999999',
      status: 'active',
    };
  },
  async templatesState() {
    return 'ready';
  },
};

export const makeMetaOnboarding = (production: boolean): MetaOnboarding =>
  production ? graphOnboarding : mockOnboarding;
