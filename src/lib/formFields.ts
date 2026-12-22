import { z } from 'zod'

// Native select values are strings. Boolean('false') would be true.
export const optionalBoolean = z.preprocess(
  (value) => (value === 'true' ? true : value === 'false' ? false : value),
  z.boolean().optional(),
)
