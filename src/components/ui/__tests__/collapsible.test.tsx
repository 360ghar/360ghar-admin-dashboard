import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Collapsible, CollapsibleContent } from '../collapsible'
import tailwindConfig from '../../../../tailwind.config.cjs?raw'

it('sets the height variable that the open and close animations of the sidebar read', () => {
  const { container } = render(<Collapsible open><CollapsibleContent>Links</CollapsibleContent></Collapsible>)
  const style = container.querySelector('[data-state="open"][style]')?.getAttribute('style')

  const variables = [...tailwindConfig.matchAll(/height: "var\((--[\w-]+)\)"/g)].map((match) => match[1])
  expect(variables).toHaveLength(2)
  for (const variable of variables) expect(style).toContain(`${variable}:`)
})
