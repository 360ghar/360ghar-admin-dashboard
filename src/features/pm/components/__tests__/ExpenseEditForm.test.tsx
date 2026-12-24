import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Expense } from '@/types/pm'
import ExpenseEditForm from '../ExpenseEditForm'

const mocks = vi.hoisted(() => ({ upload: vi.fn(), submit: vi.fn(), toast: vi.fn() }))

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }), toast: mocks.toast }))

const expense = {
  id: 7, owner_id: 3, property_id: 4, title: 'Plumber', category: 'maintenance', amount: 1200, expense_date: '2026-12-01',
} as Expense

const renderForm = () => render(
  <ExpenseEditForm expense={expense} onUploadReceipt={mocks.upload} onSubmit={mocks.submit} isSubmitting={false} />,
)
const pickFile = (file: File) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}
const receipt = () => new File(['receipt'], 'receipt.pdf', { type: 'application/pdf' })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

describe('ExpenseEditForm receipt', () => {
  beforeEach(() => {
    mocks.toast.mockReset()
    mocks.upload.mockReset().mockResolvedValue(57)
    mocks.submit.mockReset().mockResolvedValue(undefined)
  })

  it('drops the earlier receipt when the next file is over the limit', async () => {
    renderForm()
    pickFile(receipt())
    const tooLarge = receipt()
    Object.defineProperty(tooLarge, 'size', { value: 21 * 1024 * 1024 })
    pickFile(tooLarge)
    save()

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No changes' })))
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('reuses the uploaded receipt when the save is retried after a failure', async () => {
    mocks.submit.mockRejectedValueOnce(new Error('Update failed'))
    renderForm()
    pickFile(receipt())
    save()
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Failed' })))

    save()
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(2))
    expect(mocks.upload).toHaveBeenCalledTimes(1)
    expect(mocks.submit).toHaveBeenLastCalledWith({ receipt_document_id: 57 })
  })
})
