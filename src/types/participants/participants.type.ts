import type { z } from 'zod';

import type {
  eventoParticipanteSchema,
  eventoParticipanteDataSchema,
  eventosParticipanteDataSchema,
  participanteMeDataSchema,
  participanteSchema,
  registroBodySchema,
  registroDataSchema,
  registroFormSchema,
} from '@/schemas/participants/participants.schema';

/** Body de POST /api/participantes/registro (ya normalizado: nombre recortado, identidad sin guiones). */
export type RegistroBody = z.infer<typeof registroBodySchema>;
/** Valores del formulario de registro, tal como se escriben. */
export type RegistroFormValues = z.input<typeof registroFormSchema>;
export type Participante = z.infer<typeof participanteSchema>;
export type RegistroData = z.infer<typeof registroDataSchema>;
export type ParticipanteMeData = z.infer<typeof participanteMeDataSchema>;
/** Un evento de la lista del participante (la API trae también su boleto, que no se muestra). */
export type EventoParticipante = z.infer<typeof eventoParticipanteSchema>;
export type MisEventosData = z.infer<typeof eventosParticipanteDataSchema>;
export type MiEventoData = z.infer<typeof eventoParticipanteDataSchema>;
