import { SETU } from '@setu/shared';

/**
 * Event publishing lives in @setu/shared so Consent and Storage share one
 * implementation: NATS when NATS_URL is set, logging otherwise, and never a
 * failed request because the broker is down.
 */
export {
  createEventPublisherFromEnv,
  createLoggingPublisher,
  createNatsPublisher,
  createRecordingPublisher,
  type EventPublisher,
} from '@setu/shared';

export const CONSENT_CHANGED = SETU.EVENTS.CONSENT_CHANGED;
