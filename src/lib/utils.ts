import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Initials from a display name (e.g. "Jane Doe" -> "JD"), for avatar fallbacks. */
export function getInitials(fullName: string | null | undefined, fallback = 'U'): string {
  if (!fullName) return fallback
  const initials = fullName.split(' ').map((n) => n[0]).join('').toUpperCase()
  return initials || fallback
}

