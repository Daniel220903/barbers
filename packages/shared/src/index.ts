import { z } from 'zod';

export const healthPath = '/api/health';
export const healthSchema = z.object({ ok: z.boolean() });
export type Health = z.infer<typeof healthSchema>;

export const slugSchema = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const catalogSchema = z.object({
  timezone: z.string().default('America/Mexico_City'),
  bookingsEnabled: z.boolean(),
  turnstileSiteKey: z.string().max(100).optional(),
  loyaltyEnabled: z.boolean().default(false),
  currency: z.string().regex(/^[A-Z]{3}$/),
  services: z.array(z.object({
    version: z.number().int(), id: z.string(), name: z.string(), priceMinor: z.number().int().nonnegative(),
    durationMinutes: z.number().int().positive(),
  })),
  hours: z.array(z.object({
    weekday: z.number().int().min(1).max(7),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })),
});
export type Catalog = z.infer<typeof catalogSchema>;

export const capacitySchema = z.enum(['single', 'resource', 'pooled']);
export const intervalSchema = z.object({
  start: z.number().int().min(0).max(1439),
  end: z.number().int().min(1).max(1440),
}).refine(slot => slot.start < slot.end);
export const dayEditSchema = z.object({
  version: z.number().int().positive(),
  resource: z.string().min(1).max(128).nullable(),
  day: z.number().int().min(1).max(7),
  inherit: z.boolean(),
  intervals: z.array(intervalSchema).max(24),
}).strict().refine(edit => !edit.inherit || (edit.resource !== null && edit.intervals.length === 0))
  .refine(edit => edit.intervals.every((slot, i, all) => i === 0 || slot.start >= all[i - 1].end));
export const modeEditSchema = z.discriminatedUnion('mode', [
  z.object({ version: z.number().int().positive(), mode: z.enum(['single','resource']) }).strict(),
  z.object({ version: z.number().int().positive(), mode: z.literal('pooled'), count: z.number().int().positive() }).strict(),
]);
export const barberSchema = z.object({ name: z.string().trim().min(1).max(100) }).strict();
export const serviceInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  priceMinor: z.number().int().nonnegative(),
  durationMinutes: z.number().int().positive(),
  active: z.boolean(),
}).strict();
export const createServiceSchema = serviceInputSchema.extend({ id: z.uuid() });
export const updateServiceSchema = serviceInputSchema.extend({ version: z.number().int().positive() });
const ownerServiceSchema = updateServiceSchema.extend({ id: z.string() });
export type OwnerService = z.infer<typeof ownerServiceSchema>;
export const ownerAgendaSchema = z.object({
  name: z.string(), mode: capacitySchema, count: z.number().int().positive().nullable(), version: z.number(),
  currency: z.string(), services: z.array(ownerServiceSchema),
  resources: z.array(z.object({ id: z.string(), name: z.string() })),
  overrides: z.array(z.object({ resource: z.string(), day: z.number() })),
  hours: z.array(z.object({ resource: z.string().nullable(), day: z.number(), start: z.number(), end: z.number() })),
});
export type OwnerAgenda = z.infer<typeof ownerAgendaSchema>;




const dateSchema = z.iso.date();
const serviceKey = z.string().min(1).max(128);
const startTime = z.number().int().min(0).max(8_000_000_000_000_000);
const accessToken = z.string().regex(/^[0-9a-f]{64}$/);
export const bookingQuery = z.object({ service:serviceKey, date:dateSchema, resource:serviceKey.optional() }).strict();
export const createBooking = z.object({
  service:serviceKey, resource:serviceKey.optional(), start:startTime, version:z.number().int().positive(),
  token:accessToken, name:z.string().trim().min(1).max(120), phone:z.string().trim().min(7).max(32),
  turnstile:z.string().min(1).max(2048).optional(),
}).strict();
export const manageBooking = z.object({token:accessToken,date:dateSchema.optional(),start:startTime.optional()}).strict();

export const agendaDate = z.iso.date();
export const agendaBlock = z.object({ date:agendaDate, start:z.iso.time({precision:-1}), end:z.iso.time({precision:-1}), resource:serviceKey.optional() }).strict();
export const appointmentTransition = z.object({status:z.enum(['completed','cancelled','no_show']),reason:z.string().trim().min(1).max(240).optional()}).strict();

export const loyaltyProgram = z.object({required:z.number().int().min(1).max(100),description:z.string().trim().min(1).max(240),
  days:z.number().int().min(1).max(3650).nullable(),services:z.array(serviceKey).min(1).max(50)
    .refine(ids=>new Set(ids).size===ids.length)}).strict();
export const attendanceInput = z.object({name:z.string().trim().min(1).max(120),phone:z.string().trim().min(7).max(32),
  service:serviceKey}).strict();
// El token de la tarjeta llega en el primer enlace; después viaja en una cookie HttpOnly.
export const loyaltyAccess = z.object({token:accessToken.optional()}).strict();
export const loyaltyClaim = loyaltyAccess.extend({qr:accessToken});
export const loyaltyCode = loyaltyAccess.extend({code:z.string().regex(/^\d{6}$/)});



