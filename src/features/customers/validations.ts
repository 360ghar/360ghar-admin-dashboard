import { z } from 'zod'

export const customerActionSchema = z.object({
  reason: z.string().trim().min(3).max(240),
  value: z.string().trim().min(1).max(500),
  due: z.string().datetime().nullable(),
})
export type CustomerActionForm = z.infer<typeof customerActionSchema>
