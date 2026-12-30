import { fireEvent, render, screen } from '@testing-library/react'
import MultiSelect from '../multi-select'

const options = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }]

it('puts no button inside its button, and the cross of a choice removes only that choice', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const onChange = vi.fn()
  render(<MultiSelect options={options} selected={['a', 'b']} onChange={onChange} />)
  expect(document.querySelector('button button')).toBeNull()
  expect(errors).not.toHaveBeenCalled()
  errors.mockRestore()

  const cross = screen.getByText('Alpha').querySelector('svg')?.parentElement
  fireEvent.click(cross as Element)
  expect(onChange).toHaveBeenCalledExactlyOnceWith(['b'])
  expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false')
})
