import { api } from '@/shared/lib/api-client';
import type { WhatsAppConnection } from '@/features/whatsapp/api/whatsapp.types';
import { launchEmbeddedSignup } from '@/features/whatsapp/lib/embedded-signup';

export const onboardWhatsApp = async () =>
  api.post<WhatsAppConnection>('/whatsapp/onboard', await launchEmbeddedSignup());
