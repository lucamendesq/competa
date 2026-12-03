import { whatsappOnboardSchema, whatsappTestSendSchema } from '@competa/contracts';
import { Effect, Layer } from 'effect';
import env from '../../config/env.js';
import { FirmContext } from '../../http/context.js';
import { handler } from '../../http/envelope.js';
import { firmRoute } from '../../http/middleware/auth.js';
import { body, route } from '../../http/platform.js';
import { ServiceUnavailable } from '../../lib/app-error.js';
import { AccountantsRepo } from '../auth/accountant.repo.js';
import { OnlyOwnerCanManageTeam } from '../auth/errors.js';
import { WhatsappNotConnected, WhatsappSignupFailed } from './errors.js';
import type { FirmScope } from '../auth/scope.js';
import {
  integrationsFrom,
  makeWhatsappProvider,
  metaOnboarding,
} from '../messaging/providers/providers.js';
import { WhatsappCryptoService } from './whatsapp-crypto.service.js';
import { WhatsappRepo } from './whatsapp.repo.js';

const crypto = new WhatsappCryptoService();

const integrationOf = (scope: FirmScope) =>
  WhatsappRepo.use((repo) => repo.getIntegrationByFirm(scope));

/** Conectar e desconectar são atos do dono. */
const requireOwner = (scope: FirmScope, authUserId: string) =>
  Effect.gen(function* () {
    const owner = yield* AccountantsRepo.use((repo) => repo.isOwner(scope, authUserId));
    if (!owner) return yield* Effect.fail(new OnlyOwnerCanManageTeam());
  });

/** Os modelos de mensagem demoram a ser aprovados pela Meta; enquanto isso a integração fica
 *  em `pending_template` e é aqui, na leitura do status, que ela vira `active` (ou `error`).
 *  Falha ao perguntar à Meta não muda nada: a próxima leitura pergunta de novo. */
const settleTemplates = (scope: FirmScope, wabaId: string, encryptedToken: string) =>
  Effect.gen(function* () {
    const state = yield* Effect.promise(() =>
      metaOnboarding
        .templatesState(wabaId, crypto.decrypt(encryptedToken))
        .catch(() => 'pending' as const),
    );
    if (state === 'pending') return 'pending_template' as const;

    const status = state === 'ready' ? 'active' : 'error';
    yield* WhatsappRepo.use((repo) => repo.setStatus(scope, status));
    return status;
  });

const getStatus = route(
  'GET',
  '/whatsapp/status',
  handler(
    'GET',
    Effect.gen(function* () {
      const { scope } = yield* FirmContext;

      const integration = yield* integrationOf(scope);
      const status = !integration
        ? ('not_connected' as const)
        : integration.status === 'pending_template'
          ? yield* settleTemplates(scope, integration.wabaId, integration.accessToken)
          : integration.status;

      const trialNumber =
        status === 'active' ? undefined : yield* WhatsappRepo.use((repo) => repo.trialUsage(scope));

      return {
        status,
        displayPhoneNumber: integration?.displayPhoneNumber,
        wabaId: integration?.wabaId,
        trialNumber,
      };
    }),
  ),
  { auth: firmRoute() },
);

const onboard = route(
  'POST',
  '/whatsapp/onboard',
  handler(
    'POST',
    Effect.gen(function* () {
      const { scope, session } = yield* FirmContext;
      const input = yield* body(whatsappOnboardSchema);

      yield* requireOwner(scope, session.user.id);

      if (env.NODE_ENV === 'production' && (!env.META_APP_ID || !env.META_APP_SECRET)) {
        return yield* Effect.fail(
          new ServiceUnavailable('Conexão com o WhatsApp ainda não disponível.'),
        );
      }

      const signup = yield* Effect.tryPromise({
        try: () => metaOnboarding.connect(input),
        catch: (cause) =>
          new WhatsappSignupFailed(cause instanceof Error ? cause.message : String(cause)),
      });

      yield* WhatsappRepo.use((repo) =>
        repo.upsertIntegration(scope, {
          wabaId: input.wabaId,
          phoneNumberId: input.phoneNumberId,
          displayPhoneNumber: signup.displayPhoneNumber,
          accessToken: crypto.encrypt(signup.accessToken),
          status: signup.status,
        }),
      );

      return {
        status: signup.status,
        displayPhoneNumber: signup.displayPhoneNumber,
        wabaId: input.wabaId,
      };
    }),
  ),
  { auth: firmRoute() },
);

/** Sem `requireOwner`: qualquer membro da equipe dispara o envio de teste (quirk congelado). */
const sendTest = route(
  'POST',
  '/whatsapp/test',
  handler(
    'POST',
    Effect.gen(function* () {
      const { scope } = yield* FirmContext;
      const input = yield* body(whatsappTestSendSchema);

      const integration = yield* integrationOf(scope);
      if (!integration || integration.status !== 'active') {
        return yield* Effect.fail(new WhatsappNotConnected());
      }

      const whatsapp = makeWhatsappProvider(integrationsFrom(yield* WhatsappRepo));
      yield* Effect.promise(() =>
        whatsapp
          .send({
            tenantId: scope,
            recipient: input.phone,
            subject: 'Teste de Integração WhatsApp',
            body: 'Olá! Esta é uma mensagem de teste da integração do Competa. Se você a recebeu, está tudo pronto para usar.',
            purpose: 'test',
          })
          .catch((error: unknown) => {
            throw new Error('Falha no envio de teste: ' + String(error));
          }),
      );

      // o id devolvido pelo provider é descartado: o teste não grava linha em `message`
      return { success: true };
    }),
  ),
  { auth: firmRoute() },
);

const disconnect = route(
  'DELETE',
  '/whatsapp',
  handler(
    'DELETE',
    Effect.gen(function* () {
      const { scope, session } = yield* FirmContext;

      yield* requireOwner(scope, session.user.id);

      // idempotente: sem integração o DELETE também responde 200 `{success:true}`
      yield* WhatsappRepo.use((repo) => repo.deleteIntegration(scope));

      return { success: true };
    }),
  ),
  { auth: firmRoute() },
);

export const whatsappSettingsRoutes = Layer.mergeAll(getStatus, onboard, sendTest, disconnect);
