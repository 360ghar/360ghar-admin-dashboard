import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UploadKycDialog from '../UploadKycDialog'

const mocks = vi.hoisted(() => ({ uploadDocument: vi.fn(), toast: vi.fn() }))

vi.mock('@/features/pm/api/pmApi', () => ({
  useUploadPmDocumentMutation: () => [mocks.uploadDocument, { isLoading: false }],
}))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }), toast: mocks.toast }))

const openDialog = () => fireEvent.click(screen.getByRole('button', { name: 'Upload' }))
const pickFile = (file: File) => {
  const input = screen.getByRole('dialog').querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}

describe('UploadKycDialog file', () => {
  beforeEach(() => {
    mocks.toast.mockReset()
    mocks.uploadDocument.mockReset().mockImplementation(() => ({ unwrap: () => Promise.resolve({ id: 1 }) }))
  })

  it.each([
    ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape', () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })],
  ])('forgets the picked file when the dialog is closed with %s', async (_name, close) => {
    render(<UploadKycDialog ownerUserId={3} disabled={false} />)
    openDialog()
    pickFile(new File(['id'], 'id.pdf', { type: 'application/pdf' }))
    expect(screen.getByRole('button', { name: 'Upload' })).toBeEnabled()
    close()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    openDialog()
    expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled()
  })

  it('drops the earlier file when the next one is over the limit', () => {
    render(<UploadKycDialog ownerUserId={3} disabled={false} />)
    openDialog()
    pickFile(new File(['id'], 'id.pdf', { type: 'application/pdf' }))
    const tooLarge = new File(['scan'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(tooLarge, 'size', { value: 21 * 1024 * 1024 })
    pickFile(tooLarge)

    expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled()
  })
})
