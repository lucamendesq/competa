export type TemplateVars = { contact: string; company: string; month: string; link: string };

type WhatsappTemplate = {
  name: string;
  body: string;
  example: string[];
  params: (firm: string, vars?: TemplateVars) => string[];
};

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export const WHATSAPP_TEMPLATES: Record<string, WhatsappTemplate> = {
  link_delivery: {
    name: 'competa_link_delivery',
    body: 'Olá, {{1}}! A {{2}} precisa dos documentos de {{3}} referentes a {{4}}. Envie pelo link, sem senha: {{5}}\n\nObrigado!',
    example: [
      'Maria',
      'Contabilidade Exemplo',
      'Padaria Central',
      '10/2026',
      'https://competa.com.br/envio/exemplo',
    ],
    params: (firm, vars) => {
      if (!vars) throw new Error('link_delivery exige templateVars.');
      return [vars.contact, firm, vars.company, vars.month, vars.link].map(oneLine);
    },
  },
  test: {
    name: 'competa_test_message',
    body: 'Olá! Esta é uma mensagem de teste da integração do Competa. Se você a recebeu, está tudo pronto para usar.',
    example: [],
    params: () => [],
  },
};
