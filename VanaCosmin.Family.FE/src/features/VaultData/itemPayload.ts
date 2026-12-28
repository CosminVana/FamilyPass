import { z } from 'zod';

export const ITEM_TYPES = ['login', 'note', 'card'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

const customFieldSchema = z.object({
  name: z.string().max(100),
  value: z.string().max(2000),
  hidden: z.boolean().default(false),
});

export const itemPayloadSchema = z.object({
  type: z.enum(ITEM_TYPES),
  title: z.string().min(1).max(200),
  username: z.string().max(500).default(''),
  password: z.string().max(1000).default(''),
  urls: z.array(z.string().max(2048)).max(20).default([]),
  notes: z.string().max(10_000).default(''),
  customFields: z.array(customFieldSchema).max(50).default([]),
  totpSecret: z.string().max(500).nullable().default(null),
});

export type ItemPayload = z.output<typeof itemPayloadSchema>;

export type ItemPayloadInput = z.input<typeof itemPayloadSchema>;
