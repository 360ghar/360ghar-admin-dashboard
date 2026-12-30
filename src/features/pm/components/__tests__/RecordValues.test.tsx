import { render, screen } from '@testing-library/react'
import { RecordValues } from '../RecordValues'

it('shows free-form JSON as labelled lines, without code marks', () => {
  const { container } = render(<RecordValues value={{ living_room: { walls: 'good', leaks: false }, pets: ['cat', 'dog'], notes: null }} />)
  expect(screen.getAllByRole('term').map((term) => term.textContent)).toEqual(['Living room', 'Walls', 'Leaks', 'Pets', 'Notes'])
  expect(screen.getByText('cat, dog')).toBeInTheDocument()
  expect(screen.getByText('No')).toBeInTheDocument()
  expect(container.textContent).not.toMatch(/[{}"_]/)
})
