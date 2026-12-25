import { render, screen } from '@testing-library/react'
import { DataTable } from '../data-table'

const columns = [{ accessorKey: 'name', header: 'Name' }]

describe('DataTable', () => {
  it('renders the rows under their headers', () => {
    render(<DataTable columns={columns} data={[{ name: 'Row A' }]} />)
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Row A' })).toBeInTheDocument()
  })

  it('keeps the headers over a "No results." row when there is no data', () => {
    render(<DataTable columns={columns} data={[]} />)
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
    expect(screen.getByRole('cell', { name: 'No results.' })).toBeInTheDocument()
  })
})
