import { z } from 'zod'

// `PUT /users/{id}` is `AdminUserUpdate`: no email (changes go through Supabase), no bio.
export const userDetailSchema = z.object({
  full_name: z.string().optional(),
  phone: z.string().optional(),
  is_active: z.boolean().optional(),
})

// `PUT /users/profile` is `UserUpdate`: no email, bio, preferences or profile_image_url.
export const userProfileSchema = z.object({
  full_name: z.string().min(1, 'Name is required'),
  phone: z.string().optional(),
  date_of_birth: z.string().optional(),
})

// Clearing a valueAsNumber input produces NaN. An empty limit stays unset; 0 is a real value.
const clearedNumber = (value: unknown) => typeof value === 'number' && Number.isNaN(value) ? undefined : value
const inOrder = (min?: number, max?: number) => min === undefined || max === undefined || min <= max
const numeric = z.number({ error: 'Must be a number' })
const nonNegInt = z.preprocess(
  clearedNumber,
  numeric.int('Must be a whole number').min(0, 'Must be 0 or greater').optional(),
)
const nonNegNumber = z.preprocess(clearedNumber, numeric.min(0, 'Must be 0 or greater').optional())

export const userPreferencesSchema = z.object({
  property_type: z.array(z.string()).min(1, 'Select at least one property type'),
  // Optional: an unset purpose stays unset instead of falling back to a real value.
  purpose: z.enum(['buy', 'rent', 'short_stay']).optional(),
  budget_min: nonNegNumber,
  budget_max: nonNegNumber,
  bedrooms_min: nonNegInt,
  bedrooms_max: nonNegInt,
  area_min: nonNegNumber,
  area_max: nonNegNumber,
  location_preference: z.array(z.string()),
  max_distance_km: nonNegInt,
}).refine(data => inOrder(data.budget_min, data.budget_max), {
  message: 'Minimum budget must be less than or equal to maximum budget',
  path: ['budget_max'],
}).refine(data => inOrder(data.bedrooms_min, data.bedrooms_max), {
  message: 'Minimum bedrooms must be less than or equal to maximum bedrooms',
  path: ['bedrooms_max'],
}).refine(data => inOrder(data.area_min, data.area_max), {
  message: 'Minimum area must be less than or equal to maximum area',
  path: ['area_max'],
})

export type UserDetailFormValues = z.infer<typeof userDetailSchema>
export type UserProfileFormValues = z.infer<typeof userProfileSchema>
export type UserPreferencesFormValues = z.infer<typeof userPreferencesSchema>
export type UserProfileFormInput = z.input<typeof userProfileSchema>
export type UserPreferencesFormInput = z.input<typeof userPreferencesSchema>
