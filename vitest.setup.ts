import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Testing Library advances fake timers inside `waitFor` and `findBy*` only when
// a global `jest` exists. Tests themselves use `vi`.
;(globalThis as unknown as { jest: typeof vi }).jest = vi
