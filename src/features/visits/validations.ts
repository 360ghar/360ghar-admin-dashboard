import { z } from 'zod'

const isFutureVisit = ({ scheduled_date }: { scheduled_date: string }) =>
  !scheduled_date || new Date(scheduled_date) > new Date()
const dateError = { message: 'Scheduled date must be in the future', path: ['scheduled_date'] }

export const visitFormSchema = z.object({
  // The visitor. `POST /visits` honours `user_id` for admins and agents (other callers always own the visit).
  user_id: z.coerce.number<number>({ error: 'Select a user' }).int().min(1, 'Select a user'),
  property_id: z.coerce.number<number>().min(1, 'Property is required'),
  scheduled_date: z.string().min(1, 'Date is required'),
}).refine(isFutureVisit, dateError)

export const scheduleVisitSchema = z.object({
  property_id: z.number().min(1, 'Property is required'),
  scheduled_date: z.string().min(1, 'Date and time are required'),
  special_requirements: z.string().optional(),
}).refine(isFutureVisit, dateError)

export const completeVisitSchema = z.object({
  notes: z.string().min(1, 'Notes are required'),
  feedback: z.string().optional(),
})

export type VisitFormValues = z.infer<typeof visitFormSchema>
export type ScheduleVisitFormValues = z.infer<typeof scheduleVisitSchema>
export type CompleteVisitFormValues = z.infer<typeof completeVisitSchema>
