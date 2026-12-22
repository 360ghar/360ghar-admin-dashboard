import { z } from 'zod'
import { optionalBoolean } from '@/lib/formFields'

export const agentFormSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  contact_number: z.string().optional(),
  description: z.string().optional(),
  languages: z.string().optional(),
  agent_type: z.enum(['general', 'specialist', 'senior'], { error: (issue) => (issue.input === undefined ? 'Agent type is required' : undefined) }),
  experience_level: z.enum(['beginner', 'intermediate', 'expert'], { error: (issue) => (issue.input === undefined ? 'Experience level is required' : undefined) }),
  is_active: optionalBoolean,
  is_available: optionalBoolean,
})

export type AgentFormValues = z.infer<typeof agentFormSchema>
