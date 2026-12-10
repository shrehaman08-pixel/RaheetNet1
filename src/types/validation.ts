import { z } from 'zod';

/** Zod validation schemas for all API inputs and structured Gemini outputs. */

export const MAX_SOS_TEXT_LENGTH = 1500;

export const sosRequestBodySchema = z.object({
  rawText: z
    .string()
    .trim()
    .min(5, 'SOS message must be at least 5 characters.')
    .max(MAX_SOS_TEXT_LENGTH, `SOS message must not exceed ${MAX_SOS_TEXT_LENGTH} characters.`),
  waitingMinutes: z.number().int().min(0).max(1440).optional(),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const coordinatorLoginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  passcode: z.string().min(1).max(128),
});

export const disruptBodySchema = z.object({
  type: z.enum(['flood_road', 'vehicle_breakdown']),
  targetId: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid target identifier.'),
  reason: z.string().trim().max(240).optional(),
});

export const orderDecisionBodySchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export const orderStatusUpdateSchema = z.object({
  status: z.enum(['IN_TRANSIT', 'DELIVERED']),
});

export const idParamSchema = z.object({
  id: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid resource ID.'),
});

/** Strict structured schema used to validate Gemini SOS parsing responses. */
export const geminiSosExtractionSchema = z.object({
  language: z.enum(['en', 'hi', 'te']),
  locationName: z.string().trim().min(1).max(120),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  peopleAffected: z.number().int().min(1).max(100000),
  vulnerableGroups: z
    .array(z.enum(['infants', 'elderly', 'pregnant', 'disabled', 'injured']))
    .max(5),
  supplies: z
    .array(
      z.object({
        item: z.enum([
          'water_liters',
          'food_kits',
          'medical_kits',
          'tarpaulins',
          'blankets',
          'baby_formula',
        ]),
        quantity: z.number().int().min(1).max(10000),
      }),
    )
    .min(1)
    .max(6),
  summary: z.string().trim().min(3).max(300),
});

export type SosRequestBody = z.infer<typeof sosRequestBodySchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type DisruptBody = z.infer<typeof disruptBodySchema>;
export type GeminiSosExtraction = z.infer<typeof geminiSosExtractionSchema>;
