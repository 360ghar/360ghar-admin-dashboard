import { api } from '@/store/api'
import { fetchAllPages } from '@/store/fetchAllPages'
import type { PaginatedResponse } from '@/types/api'
import type {
  BlogPost,
  BlogPostAdmin,
  BlogPostCreate,
  BlogPostUpdate,
  BlogPostFilters,
  BlogPostListResponse,
  BlogCategory,
  BlogCategoryCreate,
  BlogCategoryUpdate,
  BlogTag,
  BlogTagCreate,
  BlogTagUpdate,
  BlogGenerationResult,
} from '@/types/blog'

/** The server writes the posts one after another: up to 45 s for the topics, then up to 3 minutes for each post. */
export const generationMaxMs = (posts: number) => (1 + posts * 3) * 60_000

/** No request lasts longer than 15 minutes at the host. The server can go on after that. */
const generationTimeoutMs = (posts: number) => Math.min(generationMaxMs(posts), 15 * 60_000)

export const blogsApi = api.injectEndpoints({
  endpoints: (builder) => ({
    // Blog Posts
    // Create returns 201 with `BlogPostAdmin` (adds author_id and preview_token).
    createBlogPost: builder.mutation<BlogPostAdmin, BlogPostCreate>({
      query: (data) => ({
        url: '/blog/posts',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: [{ type: 'BlogPost', id: 'LIST' }],
    }),

    getBlogPosts: builder.query<BlogPostListResponse, BlogPostFilters | void>({
      query: (params) => {
        const p = params || {}
        const search = new URLSearchParams()
        search.set('limit', String(p.limit || 20))
        if (p.cursor) search.set('cursor', p.cursor)
        if (p.q) search.set('q', p.q)
        if (Array.isArray(p.categories)) p.categories.forEach((c) => search.append('categories', c))
        if (Array.isArray(p.tags)) p.tags.forEach((t) => search.append('tags', t))
        if (p.status) search.set('status', String(p.status))
        return { url: '/blog/posts', params: search }
      },
      providesTags: (res) =>
        res?.items
          ? [
              ...res.items.map((b) => ({ type: 'BlogPost' as const, id: b.id })),
              { type: 'BlogPost' as const, id: 'LIST' },
            ]
          : [{ type: 'BlogPost' as const, id: 'LIST' }],
    }),

    getBlogPost: builder.query<BlogPost, string | number>({
      query: (identifier) => `/blog/posts/${identifier}`,
      providesTags: (_res, _e, id) => [{ type: 'BlogPost', id }],
    }),

    // PUT is PATCH-style: send only changed keys. An explicit null (or an empty array) clears excerpt,
    // cover_image_url, categories and tags. title, content and status reject null.
    updateBlogPost: builder.mutation<BlogPostAdmin, { identifier: string | number; data: BlogPostUpdate }>({
      query: ({ identifier, data }) => ({
        url: `/blog/posts/${identifier}`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: (_res, _e, { identifier }) => [{ type: 'BlogPost', id: identifier }, { type: 'BlogPost', id: 'LIST' }],
    }),

    deleteBlogPost: builder.mutation<void, string | number>({
      query: (identifier) => ({
        url: `/blog/posts/${identifier}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _e, id) => [{ type: 'BlogPost', id }, { type: 'BlogPost', id: 'LIST' }],
    }),

    generateBlogFromTopic: builder.mutation<BlogGenerationResult, { topic: string }>({
      query: (data) => ({
        url: '/blog/generate-from-topic',
        method: 'POST',
        body: data,
        timeout: generationTimeoutMs(1),
      }),
      invalidatesTags: [{ type: 'BlogPost', id: 'LIST' }],
    }),

    // Bulk generation returns a CursorPage of results (has_more false, limit is the count).
    generateBulkBlogs: builder.mutation<PaginatedResponse<BlogGenerationResult>, { count: number }>({
      query: (data) => ({
        url: '/blog/generate-bulk',
        method: 'POST',
        body: data,
        timeout: generationTimeoutMs(data.count),
      }),
      invalidatesTags: [{ type: 'BlogPost', id: 'LIST' }],
    }),

    // Blog Categories
    createBlogCategory: builder.mutation<BlogCategory, BlogCategoryCreate>({
      query: (data) => ({
        url: '/blog/categories',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: [{ type: 'BlogCategory', id: 'LIST' }],
    }),

    // Every category, for the post form's picker: follows next_cursor.
    listAllBlogCategories: builder.query<BlogCategory[], void>({
      queryFn: (_arg, _api, _extra, baseQuery) => fetchAllPages<BlogCategory>(baseQuery, '/blog/categories'),
      providesTags: [{ type: 'BlogCategory', id: 'LIST' }],
    }),

    updateBlogCategory: builder.mutation<BlogCategory, { identifier: string | number; data: BlogCategoryUpdate }>({
      query: ({ identifier, data }) => ({
        url: `/blog/categories/${identifier}`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: (_res, _e, { identifier }) => [
        { type: 'BlogCategory', id: identifier },
        { type: 'BlogCategory', id: 'LIST' },
        { type: 'BlogPost' },
      ],
    }),

    deleteBlogCategory: builder.mutation<void, string | number>({
      query: (identifier) => ({
        url: `/blog/categories/${identifier}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _e, id) => [
        { type: 'BlogCategory', id },
        { type: 'BlogCategory', id: 'LIST' },
        { type: 'BlogPost' },
      ],
    }),

    // Blog Tags
    createBlogTag: builder.mutation<BlogTag, BlogTagCreate>({
      query: (data) => ({
        url: '/blog/tags',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: [{ type: 'BlogTag', id: 'LIST' }],
    }),

    // Every tag, for the post form's picker: follows next_cursor.
    listAllBlogTags: builder.query<BlogTag[], void>({
      queryFn: (_arg, _api, _extra, baseQuery) => fetchAllPages<BlogTag>(baseQuery, '/blog/tags'),
      providesTags: [{ type: 'BlogTag', id: 'LIST' }],
    }),

    updateBlogTag: builder.mutation<BlogTag, { identifier: string | number; data: BlogTagUpdate }>({
      query: ({ identifier, data }) => ({
        url: `/blog/tags/${identifier}`,
        method: 'PUT',
        body: data,
      }),
      invalidatesTags: (_res, _e, { identifier }) => [
        { type: 'BlogTag', id: identifier },
        { type: 'BlogTag', id: 'LIST' },
        { type: 'BlogPost' },
      ],
    }),

    deleteBlogTag: builder.mutation<void, string | number>({
      query: (identifier) => ({
        url: `/blog/tags/${identifier}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _e, id) => [
        { type: 'BlogTag', id },
        { type: 'BlogTag', id: 'LIST' },
        { type: 'BlogPost' },
      ],
    }),
  }),
})

export const {
  // Blog Posts
  useCreateBlogPostMutation,
  useGetBlogPostsQuery,
  useGetBlogPostQuery,
  useUpdateBlogPostMutation,
  useDeleteBlogPostMutation,
  useGenerateBlogFromTopicMutation,
  useGenerateBulkBlogsMutation,
  // Blog Categories
  useCreateBlogCategoryMutation,
  useListAllBlogCategoriesQuery,
  useUpdateBlogCategoryMutation,
  useDeleteBlogCategoryMutation,
  // Blog Tags
  useCreateBlogTagMutation,
  useListAllBlogTagsQuery,
  useUpdateBlogTagMutation,
  useDeleteBlogTagMutation,
} = blogsApi
