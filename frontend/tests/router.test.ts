import { beforeEach, describe, expect, it } from 'vitest'
import router from '@/router'
import { authToken } from '@/api/session'

beforeEach(() => {
  authToken.value = ''
})

describe('dashboard route', () => {
  it('exposes /dashboard and redirects the root there', () => {
    const dashboard = router.getRoutes().find((route) => route.name === 'dashboard')
    expect(dashboard?.path).toBe('/dashboard')
    const root = router.getRoutes().find((route) => route.path === '/')
    expect(root?.redirect).toBe('/dashboard')
  })

  it('exposes the Authorization route behind the same auth guard', () => {
    const authorization = router.getRoutes().find((route) => route.name === 'authorization')
    expect(authorization?.path).toBe('/authorization')
    expect(authorization?.meta.public).toBeUndefined()
  })

  it('exposes the Audit Center route behind the same auth guard', () => {
    const audit = router.getRoutes().find((route) => route.name === 'audit')
    expect(audit?.path).toBe('/audit')
    expect(audit?.meta.public).toBeUndefined()
  })

  it('exposes the Experiment Analysis route behind the same auth guard', () => {
    const analysis = router.getRoutes().find((route) => route.name === 'analysis')
    expect(analysis?.path).toBe('/analysis')
    expect(analysis?.meta.public).toBeUndefined()
  })

  it('exposes Agent Lab as a real guarded route', () => {
    const agentLab = router.getRoutes().find((route) => route.name === 'agent-lab')
    expect(agentLab?.path).toBe('/agent-lab')
    expect(agentLab?.meta.public).toBeUndefined()
  })

  it('sends unauthenticated visitors to the login page with a redirect', async () => {
    await router.push('/dashboard')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/dashboard')
  }, 30000)

  it('sends an authenticated visitor from login to the dashboard', async () => {
    authToken.value = 'token-123'
    await router.push('/login')
    expect(router.currentRoute.value.name).toBe('dashboard')
  }, 30000)
})
