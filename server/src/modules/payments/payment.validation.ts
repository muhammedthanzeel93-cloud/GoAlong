import { z } from 'zod';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{8,128}$/;
const RAZORPAY_ORDER_ID_REGEX = /^order_[A-Za-z0-9]{6,64}$/;
const RAZORPAY_PAYMENT_ID_REGEX = /^pay_[A-Za-z0-9]{6,64}$/;
const HEX_SIGNATURE_REGEX = /^[a-f0-9]{64}$/i;

const ObjectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, { message: 'Must be a valid 24-character ObjectId' });

export const PaymentBookingIdParamSchema = z
  .object({
    bookingId: ObjectIdSchema,
  })
  .strict();

export const PaymentIdParamSchema = z
  .object({
    paymentId: ObjectIdSchema,
  })
  .strict();

export const PaymentIdempotencyKeyHeaderSchema = z
  .string()
  .trim()
  .regex(IDEMPOTENCY_KEY_REGEX, {
    message:
      'Idempotency-Key header must be 8–128 characters using letters, digits, or _ . : -',
  });

const SafeNotesSchema = z
  .record(
    z.string().trim().min(1).max(40),
    z.string().trim().max(256)
  )
  .refine((notes) => Object.keys(notes).length <= 5, {
    message: 'At most 5 custom notes are permitted',
  })
  .refine(
    (notes) =>
      !Object.keys(notes).some((k) =>
        ['__proto__', 'constructor', 'prototype'].includes(k)
      ),
    { message: 'Invalid note key' }
  );

export const InitiatePaymentSchema = z
  .object({
    notes: SafeNotesSchema.optional(),
  })
  .strict({
    message:
      'Unrecognized or unauthorized fields in payment initiation request',
  })
  .optional()
  .transform((val) => val ?? {});

export const VerifyRazorpayPaymentSchema = z
  .object({
    razorpay_order_id: z
      .string()
      .trim()
      .regex(RAZORPAY_ORDER_ID_REGEX, {
        message: 'Invalid razorpay_order_id format',
      }),
    razorpay_payment_id: z
      .string()
      .trim()
      .regex(RAZORPAY_PAYMENT_ID_REGEX, {
        message: 'Invalid razorpay_payment_id format',
      }),
    razorpay_signature: z
      .string()
      .trim()
      .regex(HEX_SIGNATURE_REGEX, {
        message: 'Invalid razorpay_signature format',
      }),
  })
  .strict({ message: 'Unrecognized fields in payment verification request' });

export const RazorpayWebhookPaymentEntitySchema = z.object({
  id: z.string().trim().min(4).max(120),
  order_id: z.string().trim().min(4).max(120).nullable().optional(),
  amount: z.number().int().min(0).optional(),
  currency: z.string().trim().max(10).optional(),
  status: z.string().trim().max(40).optional(),
  captured: z.boolean().optional(),
  error_code: z.string().trim().max(80).nullable().optional(),
  error_description: z.string().trim().max(300).nullable().optional(),
});

export const RazorpayWebhookPayloadSchema = z.object({
  event: z.string().trim().min(1).max(100),
  payload: z.object({
    payment: z
      .object({
        entity: RazorpayWebhookPaymentEntitySchema,
      })
      .optional(),
  }),
  created_at: z.number().int().optional(),
});

export type RazorpayWebhookPayload = z.infer<typeof RazorpayWebhookPayloadSchema>;
