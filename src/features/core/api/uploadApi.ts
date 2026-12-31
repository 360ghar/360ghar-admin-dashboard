import { api, UPLOAD_TIMEOUT_MS } from '@/store/api'
import type { UploadResponse } from '@/types/api'

export const uploadApi = api.injectEndpoints({
  endpoints: (builder) => ({
    // Upload file
    uploadFile: builder.mutation<UploadResponse, FormData>({
      query: (formData) => ({
        url: '/upload',
        method: 'POST',
        body: formData,
        timeout: UPLOAD_TIMEOUT_MS,
      }),
    }),
  }),
})

export const {
  useUploadFileMutation,
} = uploadApi