import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { safeReturnPath } from '../lib/return-path.js'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/Login.vue'),
    meta: { requiresAuth: false },
  },
  {
    path: '/oauth/authorize',
    name: 'Authorize',
    component: () => import('../views/AuthorizeView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/',
    name: 'Dashboard',
    component: () => import('../views/Dashboard.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/client-summary',
    name: 'ClientSummary',
    component: () => import('../views/ClientSummary.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/revenue-by-year',
    name: 'RevenueByYear',
    component: () => import('../views/RevenueByYear.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/revenue-plan',
    name: 'RevenuePlan',
    component: () => import('../views/RevenuePlan.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/expenses-by-vendor',
    name: 'ExpensesByVendor',
    component: () => import('../views/ExpensesByVendor.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/exceptions',
    name: 'Exceptions',
    component: () => import('../views/Exceptions.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/balances',
    name: 'Balances',
    component: () => import('../views/Balances.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/accounts-receivable',
    name: 'AccountsReceivable',
    component: () => import('../views/AccountsReceivable.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/journal-entries',
    name: 'JournalEntries',
    component: () => import('../views/JournalEntries.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/unearned-revenue',
    name: 'UnearnedRevenue',
    component: () => import('../views/UnearnedRevenue.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/users',
    name: 'Users',
    component: () => import('../views/Users.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('../views/Settings.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore()

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    next(to.fullPath === '/' ? '/login' : { path: '/login', query: { redirect: to.fullPath } })
  } else if (to.path === '/login' && authStore.isAuthenticated) {
    next(safeReturnPath(to.query.redirect))
  } else if (to.meta.requiresAdmin && authStore.user?.role !== 'admin') {
    next('/') // Redirect non-admins to dashboard
  } else {
    next()
  }
})

export default router
