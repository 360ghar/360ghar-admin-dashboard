import { render, screen } from '@testing-library/react'
import { DataTable } from '../data-table'

const columns = [{ accessorKey: 'name', header: 'Name' }]

describe('DataTable', () => {
  it('renders the rows under their headers', () => {
    render(<DataTable columns={columns} data={[{ name: 'Row A' }]} emptyState="Nothing here" />)
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Row A' })).toBeInTheDocument()
    expect(screen.queryByText('Nothing here')).not.toBeInTheDocument()
  })

  it('keeps the headers over a "No results." row when no empty state is given', () => {
    render(<DataTable columns={columns} data={[]} />)
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
    expect(screen.getByRole('cell', { name: 'No results.' })).toBeInTheDocument()
  })

  it('shows only the given empty state', () => {
    render(<DataTable columns={columns} data={[]} emptyState="Nothing here" />)
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
