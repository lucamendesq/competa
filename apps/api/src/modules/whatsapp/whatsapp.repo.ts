import { Context, Effect, Layer } from 'effect';
import { and, count, eq, ne } from 'drizzle-orm';
import { TRIAL_WHATSAPP_MESSAGE_CAP } from '@competa/contracts';
import env from '../../config/env.js';
import { Db } from '../../infra/database/effect.js';
import {
  whatsappIntegration,
  period,
  request,
  message,
  subscription,
} from '../../infra/database/schema/index.js';
import type { FirmScope } from '../auth/scope.js';

const make = Effect.gen(function* () {
  const db = yield* Db;

  const getIntegrationByFirm = Effect.fn('WhatsappRepo.getIntegrationByFirm')(function* (
    scope: FirmScope,
  ) {
    const [row] = yield* db.use((d) =>
      d
        .select()
        .from(whatsappIntegration)
        .where(eq(whatsappIntegration.accountingFirmId, scope))
        .limit(1),
    );

    return row;
  });

  const firmOfRequest = Effect.fn('WhatsappRepo.firmOfRequest')(function* (requestId: string) {
    const [row] = yield* db.use((d) =>
      d
        .select({ firmId: period.accountingFirmId })
        .from(request)
        .innerJoin(period, eq(period.id, request.periodId))
        .where(eq(request.id, requestId))
        .limit(1),
    );

    return row?.firmId;
  });

  const upsertIntegration = Effect.fn('WhatsappRepo.upsertIntegration')(function* (
    scope: FirmScope,
    data: {
      wabaId: string;
      phoneNumberId: string;
      displayPhoneNumber: string;
      accessToken: string;
      status: 'active' | 'pending_template';
    },
  ) {
    yield* db.use((d) =>
      d
        .insert(whatsappIntegration)
        .values({
          accountingFirmId: scope,
          wabaId: data.wabaId,
          phoneNumberId: data.phoneNumberId,
          displayPhoneNumber: data.displayPhoneNumber,
          accessToken: data.accessToken,
          status: data.status,
        })
        .onConflictDoUpdate({
          target: whatsappIntegration.accountingFirmId,
          set: {
            wabaId: data.wabaId,
            phoneNumberId: data.phoneNumberId,
            displayPhoneNumber: data.displayPhoneNumber,
            accessToken: data.accessToken,
            status: data.status,
          },
        }),
    );
  });

  const setStatus = Effect.fn('WhatsappRepo.setStatus')(function* (
    scope: FirmScope,
    status: 'active' | 'error',
  ) {
    yield* db.use((d) =>
      d
        .update(whatsappIntegration)
        .set({ status })
        .where(eq(whatsappIntegration.accountingFirmId, scope)),
    );
  });

  const deleteIntegration = Effect.fn('WhatsappRepo.deleteIntegration')(function* (
    scope: FirmScope,
  ) {
    yield* db.use((d) =>
      d.delete(whatsappIntegration).where(eq(whatsappIntegration.accountingFirmId, scope)),
    );
  });

  const getIntegrationByTenantId = Effect.fn('WhatsappRepo.getIntegrationByTenantId')(function* (
    tenantId: string,
  ) {
    const [row] = yield* db.use((d) =>
      d
        .select()
        .from(whatsappIntegration)
        .where(eq(whatsappIntegration.accountingFirmId, tenantId))
        .limit(1),
    );

    return row;
  });

  /** Uso do número do Competa pelo teste de 14 dias. `undefined` = a Contabilidade não tem
   *  esse número à disposição (não configurado, fora do teste ou teste vencido). Conta tudo
   *  o que não falhou, inclusive o que saiu por número próprio durante o teste: só errar
   *  para menos uso do número do Competa, nunca para mais. */
  const trialUsage = Effect.fn('WhatsappRepo.trialUsage')(function* (firmId: string) {
    if (!env.WHATSAPP_SHARED_PHONE_NUMBER_ID || !env.WHATSAPP_SHARED_ACCESS_TOKEN) return undefined;

    const [plan] = yield* db.use((d) =>
      d
        .select({ status: subscription.status, trialEndsAt: subscription.trialEndsAt })
        .from(subscription)
        .where(eq(subscription.accountingFirmId, firmId))
        .limit(1),
    );
    if (plan?.status !== 'trialing' || !plan.trialEndsAt || plan.trialEndsAt <= new Date()) {
      return undefined;
    }

    const [{ used }] = yield* db.use((d) =>
      d
        .select({ used: count() })
        .from(message)
        .innerJoin(request, eq(request.id, message.requestId))
        .innerJoin(period, eq(period.id, request.periodId))
        .where(
          and(
            eq(period.accountingFirmId, firmId),
            eq(message.channel, 'whatsapp'),
            ne(message.status, 'failed'),
          ),
        ),
    );

    return { used, cap: TRIAL_WHATSAPP_MESSAGE_CAP };
  });

  /** Por onde a Contabilidade manda WhatsApp agora: o número próprio ativo, ou o do Competa
   *  enquanto dura o teste e o teto. `accessToken: null` = número do Competa (token do env). */
  const senderFor = Effect.fn('WhatsappRepo.senderFor')(function* (firmId: string) {
    const own = yield* getIntegrationByTenantId(firmId);
    if (own?.status === 'active') {
      return { phoneNumberId: own.phoneNumberId, accessToken: own.accessToken };
    }

    const usage = yield* trialUsage(firmId);
    if (usage && usage.used < usage.cap) {
      return { phoneNumberId: env.WHATSAPP_SHARED_PHONE_NUMBER_ID!, accessToken: null };
    }

    return undefined;
  });

  const senderForRequest = Effect.fn('WhatsappRepo.senderForRequest')(function* (
    requestId: string,
  ) {
    const firmId = yield* firmOfRequest(requestId);
    return firmId ? yield* senderFor(firmId) : undefined;
  });

  const updateMessageDeliveryStatus = Effect.fn('WhatsappRepo.updateMessageDeliveryStatus')(
    function* (
      metaMessageId: string,
      payload: { status: 'delivered' | 'read' | 'failed'; error?: string; date?: Date },
    ) {
      const at = payload.date ?? new Date();

      yield* db.use(async (d) => {
        if (payload.status === 'delivered') {
          await d
            .update(message)
            .set({ deliveredAt: at })
            .where(eq(message.metaMessageId, metaMessageId));
        } else if (payload.status === 'read') {
          await d
            .update(message)
            .set({ readAt: at })
            .where(eq(message.metaMessageId, metaMessageId));
        } else if (payload.status === 'failed') {
          await d
            .update(message)
            .set({ status: 'failed', error: payload.error ?? 'Unknown error' })
            .where(eq(message.metaMessageId, metaMessageId));
        }
      });
    },
  );

  return {
    getIntegrationByFirm,
    firmOfRequest,
    upsertIntegration,
    setStatus,
    deleteIntegration,
    getIntegrationByTenantId,
    trialUsage,
    senderFor,
    senderForRequest,
    updateMessageDeliveryStatus,
  };
});

export class WhatsappRepo extends Context.Service<WhatsappRepo, Effect.Success<typeof make>>()(
  'competa/api/whatsapp/WhatsappRepo',
) {
  static readonly layerNoDeps = Layer.effect(WhatsappRepo, make);
  static readonly layer = this.layerNoDeps.pipe(Layer.provide(Db.layer));
}
