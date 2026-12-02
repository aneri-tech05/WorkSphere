import axios, { type AxiosError } from 'axios'

export const TOKEN_KEY = 'worksphere_token'
export const SESSION_EXPIRED_EVENT = 'worksphere:session-expired'

const configuredUrl = import.meta.env.VITE_API_URL?.trim() || 'http://localhost:5000'
const withProtocol = /^https?:\/\//i.test(configuredUrl)
  ? configuredUrl
  : `https://${configuredUrl}`
const apiRoot = withProtocol.replace(/\/+$/, '')

export const api = axios.create({
  baseURL: apiRoot.endsWith('/api') ? apiRoot : `${apiRoot}/api`,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ message?: string }>) => {
    if (
      (error.response?.status === 401 || error.response?.status === 403) &&
      localStorage.getItem(TOKEN_KEY)
    ) {
      localStorage.removeItem(TOKEN_KEY)
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    }

    return Promise.reject(error)
  },
)

export function getErrorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    if (error.response?.data?.message) {
      return error.response.data.message
    }
    if (!error.response) {
      return 'Could not reach the server. Check that the backend is running.'
    }
  }

  return fallback
}
