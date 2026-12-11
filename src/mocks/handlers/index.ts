import { albumHandlers } from '@/mocks/handlers/album.handlers';
import { authHandlers } from '@/mocks/handlers/auth.handlers';
import { eventParticipantsHandlers } from '@/mocks/handlers/event-participants.handlers';
import { eventsHandlers } from '@/mocks/handlers/events.handlers';
import { healthHandlers } from '@/mocks/handlers/health.handlers';
import { moderationHandlers } from '@/mocks/handlers/moderation.handlers';
import { presentationHandlers } from '@/mocks/handlers/presentation.handlers';
import { rafflesHandlers } from '@/mocks/handlers/raffles.handlers';
import { photosHandlers } from '@/mocks/handlers/photos.handlers';
import { participantsHandlers } from '@/mocks/handlers/participants.handlers';

export const handlers = [
  ...healthHandlers,
  ...authHandlers,
  ...participantsHandlers,
  ...eventParticipantsHandlers,
  ...eventsHandlers,
  ...photosHandlers,
  ...albumHandlers,
  ...moderationHandlers,
  ...presentationHandlers,
  ...rafflesHandlers,
];
