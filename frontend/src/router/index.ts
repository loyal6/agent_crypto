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
      children: [
        {
          path: '',
          name: 'home',
          component: () => import('@/views/HomeView.vue')
        }
      ]
    },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})

router.beforeEach((to) => {
  if (!to.meta.public && !authToken.value) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'login' && authToken.value) {
    return { name: 'home' }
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
