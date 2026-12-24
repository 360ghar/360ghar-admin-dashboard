import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UploadDocumentDialog from '../UploadDocumentDialog'

const mocks = vi.hoisted(() => ({ uploadDocument: vi.fn(), toast: vi.fn() }))

vi.mock('@/features/pm/api/pmApi', () => ({
  useUploadPmDocumentMutation: () => [mocks.uploadDocument, { isLoading: false }],
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }), toast: mocks.toast }))

const openDialog = () => fireEvent.click(screen.getByRole('button', { name: 'Upload' }))
const inputs = () => screen.getByRole('dialog').querySelectorAll('input')
const pickFile = (file: File) => fireEvent.change(inputs()[0], { target: { files: [file] } })
const setTitle = (value: string) => fireEvent.change(inputs()[1], { target: { value } })

describe('UploadDocumentDialog file', () => {
  beforeEach(() => {
    mocks.toast.mockReset()
    mocks.uploadDocument.mockReset().mockImplementation(() => ({ unwrap: () => Promise.resolve({ id: 1 }) }))
  })

  it('forgets the picked file when the dialog is cancelled', async () => {
    render(<UploadDocumentDialog ownerId={3} canUpload />)
    openDialog()
    pickFile(new File(['deed'], 'deed.pdf', { type: 'application/pdf' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    openDialog()
    setTitle('Lease')
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }))

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Missing fields' })))
    expect(mocks.uploadDocument).not.toHaveBeenCalled()
  })

  it('drops the earlier file when the next one is over the limit', () => {
    render(<UploadDocumentDialog ownerId={3} canUpload />)
    openDialog()
    pickFile(new File(['deed'], 'deed.pdf', { type: 'application/pdf' }))
    const tooLarge = new File(['scan'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(tooLarge, 'size', { value: 21 * 1024 * 1024 })
    pickFile(tooLarge)
    setTitle('Lease')
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }))

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Missing fields' }))
    expect(mocks.uploadDocument).not.toHaveBeenCalled()
  })
})
