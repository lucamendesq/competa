import { Logger } from '../../lib/logger.js';
import * as Sentry from '@sentry/node';
import { Effect } from 'effect';
import { squashError } from '../../infra/database/error.js';
import type { RequestCreatedEvent } from '../../lib/events.js';
import { asMonth, linkDeliveryEmail } from './email-body.js';
import { MessagesRepo } from './message.repo.js';

const logger = new Logger('RequestCreatedListener');

export const deliverUploadLink = (event: RequestCreatedEvent) =>
  Effect.gen(function* () {
    const messages = yield* MessagesRepo;

    yield* messages.deliver({
      requestId: event.requestId,
      purpose: 'link_delivery',
      recipient: event.contactEmail,
      ...linkDeliveryEmail(event),
    });

    if (event.contactPhone && (yield* messages.whatsappAvailable(event.requestId))) {
      yield* messages.deliver({
        requestId: event.requestId,
        purpose: 'link_delivery',
        channel: 'whatsapp',
        recipient: event.contactPhone,
        noFallback: true,
        templateVars: {
          contact: event.contactName,
          company: event.companyName,
          month: asMonth(event.referenceMonth),
          link: event.uploadUrl,
        },
        ...linkDeliveryEmail(event),
      });
    }
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.sync(() => {
        const error = squashError(cause);
        logger.error(`Falha ao entregar link da Solicitação ${event.requestId}`, error);
        Sentry.captureException(error);
      }),
    ),
  );
