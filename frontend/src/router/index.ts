import { createRouter, createWebHistory } from 'vue-router'
import { authToken } from '@/api/session'
import { setUnauthorizedHandler } from '@/api/http'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { public: true }
    },
    {
      path: '/',
      component: () => import('@/layouts/AppLayout.vue'),
      redirect: '/dashboard',
      children: [
        {
          path: 'dashboard',
          name: 'dashboard',
          component: () => import('@/views/DashboardView.vue')
        },
        {
          path: 'authorization',
          name: 'authorization',
          component: () => import('@/views/AuthorizationView.vue')
        },
        {
          path: 'audit',
          name: 'audit',
          component: () => import('@/views/AuditCenterView.vue')
        },
        {
          path: 'analysis',
          name: 'analysis',
          component: () => import('@/views/ExperimentAnalysisView.vue')
        },
        {
          path: 'agent-lab',
          name: 'agent-lab',
          component: () => import('@/views/AgentLabView.vue')
        },
        {
          path: 'connection',
          name: 'connection',
          component: () => import('@/views/HomeView.vue')
        }
      ]
    },
    { path: '/:pathMatch(.*)*', redirect: '/dashboard' }
  ]
})

router.beforeEach((to) => {
  if (!to.meta.public && !authToken.value) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'login' && authToken.value) {
    return { name: 'dashboard' }
  }
  return true
})

setUnauthorizedHandler(() => {
  authToken.value = ''
  if (router.currentRoute.value.name !== 'login') {
    void router.replace({ name: 'login' })
  }
})

export default router
