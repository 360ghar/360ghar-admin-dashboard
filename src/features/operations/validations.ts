import { z } from 'zod'
const limit = (max: number, min = 0) => z.number().int().min(min).max(max).optional()

export const operationSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  title: z.string().trim().min(1).max(140).optional(),
  agent: z.number().int().positive().nullish(),
  status: z.enum(['Open', 'In progress', 'Escalated', 'Resolved', 'Approved', 'Rejected']).optional(),
  category: z
    .enum([
      'Follow-up',
      'Inspection',
      'Support',
      'Approval',
      'Reassignment',
      'Verification',
      'Payment review',
      'Correction',
      'Reminder',
    ])
    .optional(),
  priority: z.enum(['Normal', 'High', 'Urgent']).optional(),
  audience: z.enum(['Inactive', 'New', 'High intent', 'Incomplete onboarding']).optional(),
  channel: z.enum(['call', 'email', 'chat']).optional(),
  modules: z
    .array(z.enum(['finance', 'team', 'campaigns', 'products', 'export', 'review', 'assistant']))
    .max(7)
    .optional(),
  due: z.string().datetime().nullish(),
  capacity: limit(100000),
  monthly_target: limit(100000),
  commission_bps: limit(10000),
  sla_hours: limit(720, 1),
  inactivity_days: limit(365, 1),
  priority_score: limit(100, 1),
})
export type OperationForm = z.infer<typeof operationSchema>
