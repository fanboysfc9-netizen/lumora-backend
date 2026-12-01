import { useEffect, useState } from 'react'
import { Session } from '@supabase/supabase-js'
import { getSupabaseBrowserClient, isSupabaseBrowserConfigured } from '../lib/supabase-browser'

function authErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message.trim()) {
    return error.message
  }
  return fallback
}

function logAuthFailure(stage: string, error: unknown) {
  const detail = error && typeof error === 'object' ? error as { name?: unknown; code?: unknown; status?: unknown } : {}
  console.warn('[Supabase Auth] request failed', {
    stage,
    name: typeof detail.name === 'string' ? detail.name : undefined,
    code: typeof detail.code === 'string' ? detail.code : undefined,
    status: typeof detail.status === 'number' ? detail.status : undefined
  })
}

export function useSupabaseSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const supabase = getSupabaseBrowserClient()
    if (!supabase || !isSupabaseBrowserConfigured()) {
      setError('Supabase authentication is not configured.')
      setLoading(false)
      return
    }

    let active = true
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) {
        setError(sessionError.message)
        logAuthFailure('restore-session', sessionError)
      } else {
        setError(null)
      }
      setSession(data.session)
      setLoading(false)
    }).catch((sessionError: unknown) => {
      if (!active) return
      setError(authErrorMessage(sessionError, 'Could not restore your sign-in session. Please try again.'))
      setSession(null)
      setLoading(false)
      logAuthFailure('restore-session', sessionError)
    })

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setLoading(false)
      if (nextSession || event === 'SIGNED_OUT') setError(null)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  function clearError() {
    setError(null)
  }

  async function signIn(email: string, password: string) {
    const supabase = getSupabaseBrowserClient()
    if (!supabase) {
      const error = new Error('Supabase authentication is not configured.')
      setError(error.message)
      return { error }
    }
    setError(null)
    try {
      const result = await supabase.auth.signInWithPassword({ email, password })
      if (result.error) {
        setError(result.error.message)
        logAuthFailure('sign-in', result.error)
      } else if (result.data.session) {
        setSession(result.data.session)
      }
      return result
    } catch (reason) {
      const error = new Error(authErrorMessage(reason, 'Sign in failed. Check your connection and try again.'))
      setError(error.message)
      logAuthFailure('sign-in', reason)
      return { error }
    }
  }

  async function signUp(email: string, password: string, termsAccepted: boolean) {
    const supabase = getSupabaseBrowserClient()
    if (!supabase) {
      const error = new Error('Supabase authentication is not configured.')
      setError(error.message)
      return { error }
    }
    if (!termsAccepted) {
      const error = new Error('Accept the Terms & Conditions to create an account.')
      setError(error.message)
      return { error }
    }
    setError(null)
    try {
      const result = await supabase.auth.signUp({ email, password, options: { data: { terms_accepted: true } } })
      if (result.error) {
        setError(result.error.message)
        logAuthFailure('sign-up', result.error)
      } else if (result.data.session) {
        setSession(result.data.session)
      }
      return result
    } catch (reason) {
      const error = new Error(authErrorMessage(reason, 'Account creation failed. Check your connection and try again.'))
      setError(error.message)
      logAuthFailure('sign-up', reason)
      return { error }
    }
  }

  async function resetPassword(email: string) {
    const supabase = getSupabaseBrowserClient()
    if (!supabase) {
      const error = new Error('Supabase authentication is not configured.')
      setError(error.message)
      return { error }
    }
    setError(null)
    try {
      const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/` })
      if (result.error) {
        setError(result.error.message)
        logAuthFailure('password-reset', result.error)
      }
      return result
    } catch (reason) {
      const error = new Error(authErrorMessage(reason, 'Password reset could not be requested. Please try again.'))
      setError(error.message)
      logAuthFailure('password-reset', reason)
      return { error }
    }
  }

  async function updatePassword(password: string) {
    const supabase = getSupabaseBrowserClient()
    if (!supabase) {
      const error = new Error('Supabase authentication is not configured.')
      setError(error.message)
      return { error }
    }
    setError(null)
    try {
      const result = await supabase.auth.updateUser({ password })
      if (result.error) {
        setError(result.error.message)
        logAuthFailure('password-update', result.error)
      }
      return result
    } catch (reason) {
      const error = new Error(authErrorMessage(reason, 'Password could not be updated. Please try again.'))
      setError(error.message)
      logAuthFailure('password-update', reason)
      return { error }
    }
  }

  async function signOut() {
    const supabase = getSupabaseBrowserClient()
    if (!supabase) {
      const error = new Error('Supabase authentication is not configured.')
      setError(error.message)
      return { error }
    }
    setError(null)
    try {
      const result = await supabase.auth.signOut()
      if (result.error) {
        setError(result.error.message)
        logAuthFailure('sign-out', result.error)
      } else {
        setSession(null)
      }
      return result
    } catch (reason) {
      const error = new Error(authErrorMessage(reason, 'Sign out failed. Please try again.'))
      setError(error.message)
      logAuthFailure('sign-out', reason)
      return { error }
    }
  }

  async function refreshSession() {
    const supabase = getSupabaseBrowserClient()
    if (!supabase) return null
    try {
      const result = await supabase.auth.getSession()
      if (result.error) {
        setError(result.error.message)
        logAuthFailure('refresh-session', result.error)
        return null
      }
      setError(null)
      setSession(result.data.session)
      return result.data.session
    } catch (reason) {
      setError(authErrorMessage(reason, 'Session refresh failed. Please sign in again.'))
      setSession(null)
      logAuthFailure('refresh-session', reason)
      return null
    }
  }

  return { session, loading, error, clearError, signIn, signUp, signOut, resetPassword, updatePassword, refreshSession }
}
