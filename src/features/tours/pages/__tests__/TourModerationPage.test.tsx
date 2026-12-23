import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminTourModerationItem, AdminTourModerationQuery } from '@/types/tours'
import TourModerationPage from '../TourModerationPage'

const flaggedTour: AdminTourModerationItem = {
  tour_id: 't-1',
  title: 'Sunny 3 BHK in Sector 45',
  user_id: 5,
  status: 'published',
  visibility: 'public',
  moderation_status: 'flagged',
  moderation_note: 'Shows the face of a person',
  moderated_by: 1,
  moderated_at: '2026-12-18T09:00:00Z',
  updated_at: '2026-12-18T09:00:00Z',
}

const approvedTour: AdminTourModerationItem = {
  ...flaggedTour,
  tour_id: 't-2',
  title: 'Garden villa',
  user_id: 8,
  visibility: 'unlisted',
  moderation_status: 'approved',
  moderation_note: null,
  moderated_by: null,
}

type Page = { items: AdminTourModerationItem[]; has_more: boolean; next_cursor: string | null; limit: number }
type ListResult = { currentData?: Page; isFetching: boolean; error?: unknown; refetch: () => void }

const mocks = vi.hoisted(() => ({
  listArgs: vi.fn(),
  moderate: vi.fn(),
  toast: vi.fn(),
  refetch: vi.fn(),
  list: (() => ({ isFetching: false, refetch: () => undefined })) as (args: AdminTourModerationQuery) => ListResult,
}))

vi.mock('@/hooks/redux', () => ({ useAppSelector: () => 1 }))
vi.mock('@/features/tours/components/RestrictedPreview', () => ({
  RestrictedPreview: () => <button>Review privately</button>,
  Review: ({onComplete}: {onComplete: (revision: string) => void}) =>
    <button type="button" onClick={() => onComplete('current//1')}>Mark reviewed</button>,
}))
vi.mock('@/features/tours/api/toursAdminApi', () => ({
  useGetTourPreviewQuery: () => ({ currentData: { scenes: [], review_revision: "current" }, isFetching: false }),
  useListTourModerationQuery: (args: AdminTourModerationQuery, options: unknown) => {
    mocks.listArgs(args, options)
    return mocks.list(args)
  },
  useModerateTourMutation: () => [mocks.moderate, { isLoading: false }],
}))
vi.mock('@/hooks/useUserRole', () => ({ useUserRole: () => ({ role: 'admin' }) }))
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))

const pageOf = (items: AdminTourModerationItem[], nextCursor: string | null = null): Page => ({
  items,
  has_more: nextCursor !== null,
  next_cursor: nextCursor,
  limit: 20,
})

const resolved = <T,>(value: T) => ({ unwrap: () => Promise.resolve(value) })
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) })

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>
}

const renderAt = (url = '/tours/moderation') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <TourModerationPage />
      <LocationProbe />
    </MemoryRouter>,
  )

const cardOf = (title: string) => screen.getByRole('article', { name: title })
const lastListArgs = () => (mocks.listArgs.mock.lastCall as [AdminTourModerationQuery, unknown])[0]

/** Opens the dialog from a card button and returns the dialog. */
async function openDialog(title: string, action: 'Approve' | 'Reject' | 'Flag') {
  fireEvent.click(within(cardOf(title)).getByRole('button', { name: action }))
  return screen.findByRole('dialog')
}

describe('TourModerationPage', () => {
  beforeAll(() => {
    // Reduced motion: plain cards and titles, no gsap.
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia
  })

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.list = (args) => ({
      currentData: pageOf(args.status === 'approved' ? [approvedTour] : args.status === 'rejected' ? [] : [flaggedTour]),
      isFetching: false,
      error: undefined,
      refetch: mocks.refetch,
    })
    mocks.moderate.mockImplementation(({ body }: { body: { action: string } }) =>
      resolved({ ...flaggedTour, moderation_status: body.action === 'approve' ? 'approved' : 'rejected' }),
    )
  })

  it('asks for flagged tours by default', () => {
    renderAt()
    expect(screen.getByRole('heading', { level: 1, name: 'Tour moderation' })).toBeInTheDocument()
    expect(mocks.listArgs).toHaveBeenLastCalledWith({ status: 'flagged', cursor: null, limit: 20 }, undefined)
    expect(screen.getByRole('tab', { name: 'Flagged' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Flagged')
  })

  it('uses flagged for a status that the queue does not offer', () => {
    const { unmount } = renderAt('/tours/moderation?status=none')
    expect(lastListArgs()).toEqual({ status: 'flagged', cursor: null, limit: 20 })
    unmount()
    renderAt('/tours/moderation?status=bogus')
    expect(lastListArgs()).toEqual({ status: 'flagged', cursor: null, limit: 20 })
    expect(screen.getByRole('tab', { name: 'Flagged' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows the title, reason, owner links, last action and actions of a flagged tour', () => {
    renderAt()
    const card = cardOf('Sunny 3 BHK in Sector 45')
    expect(within(card).getByText('t-1')).toBeInTheDocument()
    expect(within(card).getByText('Flagged')).toBeInTheDocument()
    expect(within(card).getByText('Reason').nextElementSibling).toHaveTextContent('Shows the face of a person')
    expect(within(card).getByText('Published')).toBeInTheDocument()
    expect(within(card).getByText('Public')).toBeInTheDocument()
    expect(within(card).getByText(/by admin #1/)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'User #5' })).toHaveAttribute('href', '/users/5')
    expect(within(card).getByRole('link', { name: 'Tour credits' })).toHaveAttribute('href', '/tours/credits/5')
    // Every action except the one that gives the current status.
    expect(within(card).getByRole('button', { name: 'Approve' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Flag' })).not.toBeInTheDocument()
  })

  it('gives a flagged tour no live viewer link, because the viewer gives not found for a hidden tour', () => {
    renderAt()
    const card = cardOf('Sunny 3 BHK in Sector 45')
    expect(within(card).queryByRole('link', { name: 'Open in viewer' })).not.toBeInTheDocument()
    expect(card.querySelector('a[href^="https://tours.360ghar.com"]')).toBeNull()
    expect(within(card).getByRole('button', { name: 'Review privately' })).toBeEnabled()
    expect(within(card).getByText('The public viewer hides this tour until you approve it.')).toBeInTheDocument()
  })

  it('gives a rejected tour no live viewer link', () => {
    mocks.list = () => ({
      currentData: pageOf([{ ...flaggedTour, moderation_status: 'rejected' }]),
      isFetching: false,
      refetch: mocks.refetch,
    })
    renderAt('/tours/moderation?status=rejected')
    const card = cardOf('Sunny 3 BHK in Sector 45')
    expect(card.querySelector('a[href^="https://tours.360ghar.com"]')).toBeNull()
    expect(within(card).getByRole('button', { name: 'Review privately' })).toBeEnabled()
  })

  it('links an approved public tour to the viewer in a new tab', () => {
    renderAt('/tours/moderation?status=approved')
    const card = cardOf('Garden villa')
    const preview = within(card).getByRole('link', { name: 'Open in viewer' })
    expect(preview).toHaveAttribute('href', 'https://tours.360ghar.com/view/t-2')
    expect(preview).toHaveAttribute('target', '_blank')
    expect(preview).toHaveAttribute('rel', 'noopener noreferrer')
    expect(within(card).queryByRole('button', { name: /Preview is not available/ })).not.toBeInTheDocument()
  })

  it.each([
    ['a draft', { status: 'draft' }],
    ['an archived', { status: 'archived' }],
    ['a private', { visibility: 'private' }],
  ] as const)('gives %s approved tour no live viewer link', (_label, patch) => {
    mocks.list = () => ({ currentData: pageOf([{ ...approvedTour, ...patch }]), isFetching: false, refetch: mocks.refetch })
    renderAt('/tours/moderation?status=approved')
    const card = cardOf('Garden villa')
    expect(card.querySelector('a[href^="https://tours.360ghar.com"]')).toBeNull()
    expect(within(card).getByRole('button', { name: 'Preview is not available for tours that are not public' })).toBeDisabled()
  })

  it('does not say that the viewer hides an approved tour, and offers flag and reject', () => {
    renderAt('/tours/moderation?status=approved')
    const card = cardOf('Garden villa')
    expect(within(card).queryByText('The public viewer hides this tour until you approve it.')).not.toBeInTheDocument()
    expect(within(card).queryByText('Reason')).not.toBeInTheDocument()
    expect(within(card).queryByText(/by admin/)).not.toBeInTheDocument()
    expect(within(card).getByText('Unlisted')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Flag' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  })

  it('approves with no note key in the body', async () => {
    renderAt()
    const dialog = await openDialog('Sunny 3 BHK in Sector 45', 'Approve')
    expect(within(dialog).getByRole('heading', { name: 'Approve tour' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', {name:'Approve'})).toBeDisabled()
    fireEvent.click(within(dialog).getByText('Mark reviewed'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(mocks.moderate).toHaveBeenCalledOnce())
    // toHaveBeenCalledWith ignores keys with an undefined value, so compare the body strictly.
    expect(mocks.moderate.mock.calls[0][0]).toStrictEqual({ tourId: 't-1', body: { action: 'approve', expected_review_revision: 'current' } })
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tour approved' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('does not reject without a reason', async () => {
    renderAt()
    const dialog = await openDialog('Sunny 3 BHK in Sector 45', 'Reject')
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: '  ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }))

    expect(await within(dialog).findByText('Give a reason of 3 to 1000 characters')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true')
    expect(mocks.moderate).not.toHaveBeenCalled()
  })

  it('rejects with the trimmed reason', async () => {
    renderAt()
    const dialog = await openDialog('Sunny 3 BHK in Sector 45', 'Reject')
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: '  The tour shows a face  ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }))

    await waitFor(() =>
      expect(mocks.moderate).toHaveBeenCalledWith({ tourId: 't-1', body: { action: 'reject', note: 'The tour shows a face' } }),
    )
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tour rejected' }))
  })

  it('starts the next dialog with an empty note', async () => {
    renderAt()
    let dialog = await openDialog('Sunny 3 BHK in Sector 45', 'Reject')
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Draft text' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    dialog = await openDialog('Sunny 3 BHK in Sector 45', 'Reject')
    expect(within(dialog).getByLabelText('Reason')).toHaveValue('')
  })

  it('goes to page 1 of the rejected tours when the Rejected tab is selected', async () => {
    mocks.list = (args) => ({
      currentData: args.status === 'flagged' ? pageOf([flaggedTour], 'c2') : pageOf([]),
      isFetching: false,
      refetch: mocks.refetch,
    })
    renderAt()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(lastListArgs()).toEqual({ status: 'flagged', cursor: 'c2', limit: 20 })

    fireEvent.click(screen.getByRole('tab', { name: 'Rejected' }))
    await waitFor(() => expect(lastListArgs()).toEqual({ status: 'rejected', cursor: null, limit: 20 }))
    expect(screen.getByTestId('location')).toHaveTextContent('/tours/moderation?status=rejected')
    expect(screen.getByRole('tab', { name: 'Rejected' })).toHaveAttribute('aria-selected', 'true')
  })

  it('moves between the tabs with the arrow keys, Home and End', () => {
    renderAt()
    const tab = (name: string) => screen.getByRole('tab', { name })
    expect(tab('Flagged')).toHaveAttribute('tabindex', '0')
    expect(tab('Rejected')).toHaveAttribute('tabindex', '-1')
    expect(tab('Approved')).toHaveAttribute('tabindex', '-1')

    const press = (from: string, key: string, to: string, search: string) => {
      fireEvent.keyDown(tab(from), { key })
      expect(tab(to)).toHaveFocus()
      expect(tab(to)).toHaveAttribute('aria-selected', 'true')
      expect(tab(to)).toHaveAttribute('tabindex', '0')
      expect(screen.getByTestId('location')).toHaveTextContent(`/tours/moderation?status=${search}`)
    }
    press('Flagged', 'ArrowRight', 'Rejected', 'rejected')
    press('Rejected', 'End', 'Approved', 'approved')
    press('Approved', 'ArrowRight', 'Flagged', 'flagged')
    press('Flagged', 'ArrowLeft', 'Approved', 'approved')
    press('Approved', 'Home', 'Flagged', 'flagged')
  })

  it('shows the empty state of each status', () => {
    mocks.list = () => ({ currentData: pageOf([]), isFetching: false, refetch: mocks.refetch })
    renderAt()
    expect(screen.getByText('No flagged tours to review')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Rejected' }))
    expect(screen.getByText('No rejected tours')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Approved' }))
    expect(screen.getByText('No approved tours')).toBeInTheDocument()
    // Approved does not mean public: a draft, archived or private tour can be approved.
    expect(
      screen.getByText(
        'Moderation does not hide approved tours. Only a published tour that is not private shows on public paths. Approved tours show here so you can flag or reject them later.',
      ),
    ).toBeInTheDocument()
  })

  it('does not call the whole queue empty when a later page is empty', () => {
    // Page 1 still holds a flagged tour. Page 2 is empty, for example after an admin moderated its last tours.
    mocks.list = (args) => ({
      currentData: args.cursor === 'c2' ? pageOf([]) : pageOf([flaggedTour], 'c2'),
      isFetching: false,
      refetch: mocks.refetch,
    })
    renderAt()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(lastListArgs()).toEqual({ status: 'flagged', cursor: 'c2', limit: 20 })

    expect(screen.getByText('No more flagged tours on this page')).toBeInTheDocument()
    expect(screen.getByText('Earlier pages can still hold tours. Go to the first page to see them.')).toBeInTheDocument()
    expect(screen.queryByText('No flagged tours to review')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Go to the first page' }))
    expect(lastListArgs()).toEqual({ status: 'flagged', cursor: null, limit: 20 })
    expect(cardOf('Sunny 3 BHK in Sector 45')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
  })

  it('goes back with Previous from an empty later page', () => {
    mocks.list = (args) => ({
      currentData: args.cursor === 'c2' ? pageOf([]) : pageOf([flaggedTour], 'c2'),
      isFetching: false,
      refetch: mocks.refetch,
    })
    renderAt('/tours/moderation?status=rejected')
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('No more rejected tours on this page')).toBeInTheDocument()
    expect(screen.queryByText('No rejected tours')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }))
    expect(lastListArgs()).toEqual({ status: 'rejected', cursor: null, limit: 20 })
    expect(cardOf('Sunny 3 BHK in Sector 45')).toBeInTheDocument()
  })

  it('says that a cached empty page can be out of date when a refresh fails', () => {
    mocks.list = () => ({
      currentData: pageOf([]),
      isFetching: false,
      error: { status: 500, data: { error: { code: 'INTERNAL_ERROR', message: 'Database is busy' } } },
      refetch: mocks.refetch,
    })
    renderAt()
    expect(screen.getByText('No flagged tours to review')).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Could not refresh the queue')
    expect(alert).toHaveTextContent('The results below can be out of date.')
    // The queue has no polling and no Refresh button: the notice offers the retry.
    fireEvent.click(within(alert).getByRole('button', { name: 'Refresh queue' }))
    expect(mocks.refetch).toHaveBeenCalledOnce()
  })

  it('shows the error state, keeps the tabs and retries', () => {
    mocks.list = () => ({
      currentData: undefined,
      isFetching: false,
      error: { status: 403, data: { error: { code: 'ADMIN_REQUIRED', message: 'Admin role required' } } },
      refetch: mocks.refetch,
    })
    renderAt()
    expect(screen.getByText('Could not load the moderation queue')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Flagged' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(mocks.refetch).toHaveBeenCalledOnce()
  })

  describe('flag or reject a tour by id', () => {
    const form = () => screen.getByRole('form', { name: 'Flag or reject a tour by id' })
    const fill = (tourId: string, reason: string) => {
      fireEvent.change(within(form()).getByLabelText('Tour id'), { target: { value: tourId } })
      fireEvent.change(within(form()).getByLabelText('Reason'), { target: { value: reason } })
    }
    const notReviewedTour: AdminTourModerationItem = {
      ...approvedTour,
      tour_id: '3f2b9c1e-0000-4000-8000-000000000009',
      title: 'Corner flat with a face in view',
      visibility: 'public',
      moderation_status: 'none',
      moderated_at: null,
    }

    it('flags a tour that is not reviewed, with the trimmed id and reason, and shows the Flagged tab', async () => {
      mocks.moderate.mockImplementation(({ body }: { body: { note: string } }) =>
        resolved({ ...notReviewedTour, moderation_status: 'flagged', moderation_note: body.note }),
      )
      renderAt('/tours/moderation?status=approved')
      fill(`  ${notReviewedTour.tour_id}  `, '  A user reported a face in scene 2  ')
      fireEvent.click(within(form()).getByRole('button', { name: 'Flag tour' }))

      await waitFor(() => expect(mocks.moderate).toHaveBeenCalledOnce())
      expect(mocks.moderate.mock.calls[0][0]).toStrictEqual({
        tourId: notReviewedTour.tour_id,
        body: { action: 'flag', note: 'A user reported a face in scene 2' },
      })
      // The admin cannot see the tour first, so the toast names the tour that changed.
      expect(mocks.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: 'Tour flagged', description: `${notReviewedTour.title} (${notReviewedTour.tour_id})` }),
      )
      await waitFor(() => expect(screen.getByRole('tab', { name: 'Flagged' })).toHaveAttribute('aria-selected', 'true'))
      expect(screen.getByTestId('location')).toHaveTextContent('/tours/moderation?status=flagged')
      expect(within(form()).getByLabelText('Tour id')).toHaveValue('')
      expect(within(form()).getByLabelText('Reason')).toHaveValue('')
    })

    it('rejects a tour by id and shows the Rejected tab', async () => {
      mocks.moderate.mockImplementation(() => resolved({ ...notReviewedTour, moderation_status: 'rejected' }))
      renderAt()
      fill(notReviewedTour.tour_id, 'Shows the face of a person')
      fireEvent.click(within(form()).getByRole('button', { name: 'Reject tour' }))

      await waitFor(() =>
        expect(mocks.moderate).toHaveBeenCalledWith({
          tourId: notReviewedTour.tour_id,
          body: { action: 'reject', note: 'Shows the face of a person' },
        }),
      )
      expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tour rejected' }))
      await waitFor(() => expect(screen.getByRole('tab', { name: 'Rejected' })).toHaveAttribute('aria-selected', 'true'))
    })

    it.each([
      ['an empty id', '   '],
      ['an id longer than 36 characters', 'x'.repeat(37)],
      ['an id with a space', 'tour 1'],
      ['a link', 'https://tours.360ghar.com/view/t-1'],
      ['the dot segment ..', '..'],
    ])('does not send %s or a short reason', async (_label, tourId) => {
      renderAt()
      fill(tourId, 'ab')
      fireEvent.click(within(form()).getByRole('button', { name: 'Flag tour' }))

      expect(await within(form()).findByText('Enter a tour id of 1 to 36 letters, digits, - or _')).toBeInTheDocument()
      expect(within(form()).getByText('Give a reason of 3 to 1000 characters')).toBeInTheDocument()
      expect(within(form()).getByLabelText('Tour id')).toHaveAttribute('aria-invalid', 'true')
      expect(mocks.moderate).not.toHaveBeenCalled()
    })

    it('links each error message to its field and marks both fields as required', async () => {
      renderAt()
      fill('', 'ab')
      fireEvent.click(within(form()).getByRole('button', { name: 'Flag tour' }))

      const tourId = within(form()).getByLabelText('Tour id')
      const reason = within(form()).getByLabelText('Reason')
      await waitFor(() => expect(tourId).toHaveAccessibleDescription('Enter a tour id of 1 to 36 letters, digits, - or _'))
      expect(reason).toHaveAccessibleDescription('Give a reason of 3 to 1000 characters')
      expect(tourId).toBeRequired()
      expect(reason).toBeRequired()
    })

    /** A moderate call that ends when the test calls finish. */
    const pendingModerate = () => {
      let finish: (item: AdminTourModerationItem) => void = () => undefined
      mocks.moderate.mockImplementation(() => ({
        unwrap: () => new Promise<AdminTourModerationItem>((resolve) => { finish = resolve }),
      }))
      return (item: AdminTourModerationItem) => act(() => { finish(item) })
    }

    it('keeps a value that the admin types while the request runs', async () => {
      const finish = pendingModerate()
      renderAt()
      fill(notReviewedTour.tour_id, 'Shows the face of a person')
      fireEvent.click(within(form()).getByRole('button', { name: 'Flag tour' }))
      await waitFor(() => expect(mocks.moderate).toHaveBeenCalledOnce())

      fireEvent.change(within(form()).getByLabelText('Tour id'), { target: { value: 'next-tour' } })
      finish({ ...notReviewedTour, moderation_status: 'flagged' })

      await waitFor(() => expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Tour flagged' })))
      expect(within(form()).getByLabelText('Tour id')).toHaveValue('next-tour')
      expect(within(form()).getByLabelText('Reason')).toHaveValue('Shows the face of a person')
    })

    it('shows the tab of the tour also when the admin selects another tab during the request', async () => {
      const finish = pendingModerate()
      renderAt()
      fill(notReviewedTour.tour_id, 'Shows the face of a person')
      fireEvent.click(within(form()).getByRole('button', { name: 'Flag tour' }))
      await waitFor(() => expect(mocks.moderate).toHaveBeenCalledOnce())

      fireEvent.click(screen.getByRole('tab', { name: 'Approved' }))
      expect(screen.getByTestId('location')).toHaveTextContent('/tours/moderation?status=approved')
      finish({ ...notReviewedTour, moderation_status: 'flagged' })

      await waitFor(() => expect(screen.getByRole('tab', { name: 'Flagged' })).toHaveAttribute('aria-selected', 'true'))
      expect(screen.getByTestId('location')).toHaveTextContent('/tours/moderation?status=flagged')
    })

    it('shows not found on the tour id field and keeps the typed values', async () => {
      mocks.moderate.mockImplementation(() =>
        rejected({ status: 404, data: { error: { code: 'TOUR_NOT_FOUND', message: 'Tour not found' } } }),
      )
      renderAt()
      fill('no-such-tour', 'Shows the face of a person')
      fireEvent.click(within(form()).getByRole('button', { name: 'Reject tour' }))

      expect(await within(form()).findByText('No tour has this id, or the tour is deleted.')).toBeInTheDocument()
      expect(mocks.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: 'Could not moderate the tour', description: 'Tour not found', variant: 'destructive' }),
      )
      expect(within(form()).getByLabelText('Tour id')).toHaveValue('no-such-tour')
      expect(screen.getByRole('tab', { name: 'Flagged' })).toHaveAttribute('aria-selected', 'true')
    })

    it('puts a 422 on the reason field', async () => {
      mocks.moderate.mockImplementation(() =>
        rejected({
          status: 422,
          data: {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid',
              details: { fields: [{ field: 'body.note', msg: 'flag needs a note', type: 'value_error' }] },
            },
          },
        }),
      )
      renderAt()
      fill('t-9', 'Shows the face of a person')
      fireEvent.click(within(form()).getByRole('button', { name: 'Flag tour' }))

      expect(await within(form()).findByText('Flag needs a note')).toBeInTheDocument()
      expect(within(form()).getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true')
    })
  })

  it('shows a toast and the error in the dialog when the tour no longer exists', async () => {
    mocks.moderate.mockImplementation(() =>
      rejected({ status: 404, data: { error: { code: 'TOUR_NOT_FOUND', message: 'Tour not found' } } }),
    )
    renderAt()
    const dialog = await openDialog('Sunny 3 BHK in Sector 45', 'Approve')
    expect(within(dialog).getByRole('button', {name:'Approve'})).toBeDisabled()
    fireEvent.click(within(dialog).getByText('Mark reviewed'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }))

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: 'Could not moderate the tour', description: 'Tour not found', variant: 'destructive' }),
      ),
    )
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Tour not found')
  })
})
