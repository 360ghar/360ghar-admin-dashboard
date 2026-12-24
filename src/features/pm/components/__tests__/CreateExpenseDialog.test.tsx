import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CreateExpenseDialog from '../CreateExpenseDialog'

const mocks = vi.hoisted(() => ({ uploadDocument: vi.fn(), createExpense: vi.fn(), toast: vi.fn() }))

vi.mock('@/features/pm/api/pmApi', () => ({
  useUploadPmDocumentMutation: () => [mocks.uploadDocument, { isLoading: false }],
  useCreatePmExpenseMutation: () => [mocks.createExpense, { isLoading: false }],
}))
vi.mock('@/features/pm/components/PmPropertyPicker', () => ({
  PmPropertyPicker: ({ onSelect }: { onSelect: (property: unknown) => void }) => (
    <button type="button" onClick={() => onSelect({ id: 4, owner_id: 3 })}>Pick property</button>
  ),
}))
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin' }) }))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }), toast: mocks.toast }))

const receipt = () => new File(['receipt'], 'receipt.pdf', { type: 'application/pdf' })

const openDialog = () => fireEvent.click(screen.getByRole('button', { name: 'Add expense' }))

const pickFile = (file: File) => {
  const input = screen.getByRole('dialog').querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}

const fillExpense = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Pick property' }))
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '1200' } })
  fireEvent.change(screen.getByLabelText('Expense date'), { target: { value: '2026-12-01' } })
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

describe('CreateExpenseDialog receipt', () => {
  beforeEach(() => {
    mocks.toast.mockReset()
    mocks.uploadDocument.mockReset().mockImplementation(() => ({ unwrap: () => Promise.resolve({ id: 57 }) }))
    mocks.createExpense.mockReset().mockImplementation(() => ({ unwrap: () => Promise.resolve({}) }))
  })

  it('does not attach a receipt that was picked before Cancel to the next expense', async () => {
    render(<CreateExpenseDialog ownerId={3} />)
    openDialog()
    pickFile(receipt())
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    openDialog()
    fillExpense()
    save()

    await waitFor(() => expect(mocks.createExpense).toHaveBeenCalledTimes(1))
    expect(mocks.uploadDocument).not.toHaveBeenCalled()
    expect(mocks.createExpense.mock.calls[0][0]).toMatchObject({ receipt_document_id: undefined })
  })
})
