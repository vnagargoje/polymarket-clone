import { z } from 'zod';

export const outcomeSchema = z.object({
    id: z.string(),
    name: z.string(),
    price: z.number().min(0).max(1),
    volume: z.number().optional(),
});

export const marketSchema = z.object({
    id: z.string(),
    title: z.string(),
    description: z.string(),
    category: z.string(),
    volume: z.number(),
    endDate: z.string(),
    outcomes: z.array(outcomeSchema),
    active: z.boolean(),
    image: z.string().optional(),
});

export const marketListSchema = z.array(marketSchema);

export const apiResponseSchema = <T extends z.ZodType>(dataSchema: T) =>
    z.object({
        data: dataSchema,
        meta: z.object({
            total: z.number(),
            page: z.number(),
            limit: z.number(),
        }).optional(),
    });
