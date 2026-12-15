import { z } from 'zod'
import { optionalBoolean } from '@/lib/formFields'

const numPreprocess = (v: unknown) => (v === '' || v === null || v === undefined ? undefined : Number(v))

const roomCount = z.preprocess(numPreprocess, z.number().int().min(0).max(50).default(0))
const optionalPrice = z.preprocess(numPreprocess, z.number().min(0).optional())

export const propertyFormSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters'),
  description: z.string().optional(),
  property_type: z.enum([
    'house', 'apartment', 'builder_floor', 'room', 'villa', 'plot', 'condo',
    'penthouse', 'studio', 'loft', 'pg', 'flatmate', 'office', 'shop', 'warehouse',
  ], { error: (issue) => (issue.input === undefined ? 'Property type is required' : undefined) }),
  purpose: z.enum(['buy', 'rent', 'short_stay'], { error: (issue) => (issue.input === undefined ? 'Purpose is required' : undefined) }),
  status: z.string().optional(),
  base_price: z.preprocess(numPreprocess, z.number({ error: 'Price is required' }).min(1, 'Price must be greater than 0').max(9999999999.99, 'Price is too large')),
  city: z.string().min(1, 'City is required'),
  locality: z.string().min(1, 'Locality is required'),
  address: z.string().optional(),
  latitude: z.preprocess(numPreprocess, z.number().min(-90, 'Latitude must be between -90 and 90').max(90, 'Latitude must be between -90 and 90').optional()),
  longitude: z.preprocess(numPreprocess, z.number().min(-180, 'Longitude must be between -180 and 180').max(180, 'Longitude must be between -180 and 180').optional()),
  owner_id: z.preprocess(numPreprocess, z.number().optional()),
  is_available: optionalBoolean,
  available_from: z.string().optional(),
  amenity_ids: z.array(z.number()).optional(),
  pincode: z.string().optional(),
  area_sqft: z.preprocess(numPreprocess, z.number({ error: 'Area is required' }).min(1, 'Area must be greater than 0').max(1000000, 'Area is too large')),
  bedrooms: roomCount,
  bathrooms: roomCount,
  balconies: roomCount,
  parking_spaces: z.preprocess(numPreprocess, z.number().int().min(0).max(100).default(0)),
  floor_number: z.preprocess(numPreprocess, z.number().int().min(-5).max(200).default(0)),
  total_floors: z.preprocess(numPreprocess, z.number().int().min(1).max(200).default(1)),
  age_of_property: z.preprocess(numPreprocess, z.number().int().min(0).max(500).default(0)),
  max_occupancy: z.preprocess(numPreprocess, z.number().int().min(1).max(1000).default(1)),
  minimum_stay_days: z.preprocess(numPreprocess, z.number().int().min(1).max(3650).default(1)),
  features: z.array(z.string()).optional(),
  owner_name: z.string().optional(),
  owner_contact: z.string().optional(),
  monthly_rent: optionalPrice,
  daily_rate: optionalPrice,
  kitchen_type: z.enum(['vegetarian', 'non_vegetarian', 'eggetarian', 'any']).optional(),
  ventilation_type: z.enum(['good', 'average', 'poor']).optional(),
  furnishing_level: z.enum(['furnished', 'semi_furnished', 'unfurnished']).optional(),
  windows_count: z.preprocess(numPreprocess, z.number().min(0).max(100).optional()),
  ventilation_shafts: z.preprocess(numPreprocess, z.number().min(0).max(50).optional()),
  setup_cost: optionalPrice,
  other_charges: optionalPrice,
  other_charges_description: z.string().max(300, 'Must be 300 characters or fewer').optional(),
}).refine(
  (d) => d.floor_number == null || d.total_floors == null || d.total_floors >= d.floor_number,
  { message: 'Total floors must be >= floor number', path: ['total_floors'] },
).superRefine((d, ctx) => {
  const isSharedListing = d.property_type === 'pg' || d.property_type === 'flatmate'
  if (isSharedListing && d.purpose !== 'rent') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['purpose'], message: 'PG and flatmate listings must be for rent' })
  }
  if ((d.purpose === 'rent' || isSharedListing) && (d.monthly_rent == null || d.monthly_rent <= 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['monthly_rent'], message: 'Monthly rent is required for rent listings' })
  }
})

export type PropertyFormValues = z.infer<typeof propertyFormSchema>

/**
 * Parity schema for the alternate (currently unrouted) page-style form stack.
 * Kept as an alias of the live schema so the two can never drift apart.
 */
export const propertyFormPageSchema = propertyFormSchema
export type PropertyFormPageValues = z.infer<typeof propertyFormPageSchema>

export const propertySearchSchema = z.object({
  q: z.string().optional(),
  property_type: z.array(z.string()).optional(),
  purpose: z.string().optional(),
  status: z.string().optional(),
  price_min: z.number().optional(),
  price_max: z.number().optional(),
  bedrooms_min: z.number().optional(),
  bedrooms_max: z.number().optional(),
  bathrooms_min: z.number().optional(),
  bathrooms_max: z.number().optional(),
  area_min: z.number().optional(),
  area_max: z.number().optional(),
  city: z.string().optional(),
  locality: z.string().optional(),
  pincode: z.string().optional(),
  amenities: z.array(z.string()).optional(),
  features: z.array(z.string()).optional(),
  sort_by: z.string().optional(),
  cursor: z.string().nullable().optional(),
  limit: z.number().optional(),
  furnishing: z.array(z.string()).optional(),
  kitchen_type: z.array(z.string()).optional(),
  ventilation_type: z.array(z.string()).optional(),
  windows_min: z.number().optional(),
  has_lift: z.boolean().optional(),
})

export type PropertySearchValues = z.infer<typeof propertySearchSchema>
