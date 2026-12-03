export type EmbeddedSignupResult = { code: string; wabaId: string; phoneNumberId: string };

type FacebookLoginResponse = { authResponse?: { code?: string } | null };

type FacebookSdk = {
  init(options: { appId: string; version: string; xfbml: boolean }): void;
  login(callback: (response: FacebookLoginResponse) => void, options: object): void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

const APP_ID = import.meta.env.VITE_META_APP_ID;
const CONFIG_ID = import.meta.env.VITE_META_CONFIG_ID;
const GRAPH_VERSION = 'v20.0';
const FACEBOOK_ORIGINS = ['https://www.facebook.com', 'https://web.facebook.com'];
const CANCELLED = 'Conexão cancelada antes de terminar.';

const MOCK_SIGNUP: EmbeddedSignupResult = {
  code: 'mock_code',
  wabaId: 'mock_waba_id',
  phoneNumberId: 'mock_phone_number_id',
};

const loadSdk = () =>
  new Promise<FacebookSdk>((resolve, reject) => {
    if (window.FB) return resolve(window.FB);

    window.fbAsyncInit = () => {
      window.FB!.init({ appId: APP_ID!, version: GRAPH_VERSION, xfbml: false });
      resolve(window.FB!);
    };

    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/pt_BR/sdk.js';
    script.async = true;
    script.onerror = () => reject(new Error('Não foi possível carregar o login do Facebook.'));
    document.body.append(script);
  });

const parseSignupMessage = (event: MessageEvent) => {
  if (!FACEBOOK_ORIGINS.includes(event.origin)) return undefined;

  try {
    const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    return data?.type === 'WA_EMBEDDED_SIGNUP' ? data : undefined;
  } catch {
    return undefined;
  }
};

/** O fluxo devolve duas coisas por canais diferentes: o `code` no callback do login e os ids
 *  da conta e do número numa mensagem do popup, em ordem não garantida. Sem as variáveis da
 *  Meta (dev e testes) devolve um cadastro de mentira; em produção isso seria um erro mudo. */
export const launchEmbeddedSignup = async (): Promise<EmbeddedSignupResult> => {
  if (!APP_ID || !CONFIG_ID) {
    if (import.meta.env.PROD) throw new Error('Conexão com o WhatsApp ainda não disponível.');
    return MOCK_SIGNUP;
  }

  const facebook = await loadSdk();

  return new Promise((resolve, reject) => {
    let code: string | undefined;
    let ids: Pick<EmbeddedSignupResult, 'wabaId' | 'phoneNumberId'> | undefined;

    const finish = (error?: Error) => {
      if (error) {
        window.removeEventListener('message', onMessage);
        return reject(error);
      }
      if (!code || !ids) return;
      window.removeEventListener('message', onMessage);
      resolve({ code, ...ids });
    };

    const onMessage = (event: MessageEvent) => {
      const message = parseSignupMessage(event);
      if (!message) return;

      if (message.event === 'FINISH') {
        ids = { wabaId: message.data.waba_id, phoneNumberId: message.data.phone_number_id };
        finish();
      } else if (message.event === 'CANCEL') {
        finish(new Error(CANCELLED));
      }
    };

    window.addEventListener('message', onMessage);

    facebook.login(
      (response) => {
        code = response.authResponse?.code;
        finish(code ? undefined : new Error(CANCELLED));
      },
      {
        config_id: CONFIG_ID,
        response_type: 'code',
        override_default_response_type: true,
        extras: { setup: {}, featureType: '', sessionInfoVersion: '3' },
      },
    );
  });
};
