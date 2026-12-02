import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { defineComponent, h, nextTick, onMounted } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth.store'
import { monthlySummaryPaths, monthlySummaryScreens } from '@/modules/admin/monthly-summary-routes'
import AppLayout from './AppLayout.vue'

const root = defineComponent({ render: () => h(RouterView) })
const adminPaths = [
  ['/admin/students', 'students'],
  ['/admin/staff', 'staff'],
  ['/admin/classes', 'classes'],
  ['/admin/sessions', 'sessions'],
  [monthlySummaryPaths.classes, 'monthly-learning-classes'],
  [monthlySummaryPaths.students, 'monthly-learning-students'],
  [monthlySummaryPaths.accountingOverview, 'monthly-finance-overview'],
  [monthlySummaryPaths.tuition, 'monthly-finance-tuition'],
  [monthlySummaryPaths.staffPay, 'monthly-finance-staff-pay'],
  [monthlySummaryPaths.cashFlow, 'monthly-finance-cash-flow'],
  ['/admin/timesheets', 'timesheets'],
] as const

function page(name: string, onMount: () => void) {
  return defineComponent({
    name,
    setup() {
      onMounted(onMount)
      return () => [
        h('span', { 'data-testid': `${name}-fragment-start` }),
        h('div', { 'data-testid': name }, name),
      ]
    },
  })
}

function mountLayout(router: ReturnType<typeof createRouter>) {
  return mount(root, {
    global: {
      plugins: [createPinia(), router],
    },
  })
}

async function finishRouteTransition(wrapper: ReturnType<typeof mount>) {
  const routeView = wrapper.find('.app-route-view')
  if (routeView.exists()) await routeView.trigger('transitionend')
  await flushPromises()
  await nextTick()
}

describe('AppLayout route view lifecycle', () => {
  it('renders and mounts the selected sidebar page after each path change', async () => {
    const mounts = {
      students: vi.fn(),
      staff: vi.fn(),
      classes: vi.fn(),
      sessions: vi.fn(),
      'monthly-learning-classes': vi.fn(),
      'monthly-learning-students': vi.fn(),
      'monthly-finance-overview': vi.fn(),
      'monthly-finance-tuition': vi.fn(),
      'monthly-finance-staff-pay': vi.fn(),
      'monthly-finance-cash-flow': vi.fn(),
      timesheets: vi.fn(),
    }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/auth/change-password', component: page('change-password', vi.fn()) },
        ...adminPaths.map(([path, name]) => ({
          path,
          component: AppLayout,
          children: [{ path: '', component: page(name, mounts[name]) }],
        })),
      ],
    })

    await router.push('/admin/students')
    await router.isReady()
    const wrapper = mountLayout(router)
    await flushPromises()
    await nextTick()
    expect(wrapper.find('[data-testid="students"]').exists()).toBe(true)

    for (const [path, name] of adminPaths.slice(1)) {
      await router.push(path)
      await flushPromises()
      await nextTick()
      await finishRouteTransition(wrapper)

      expect(router.currentRoute.value.path).toBe(path)
      expect(wrapper.find('.app-route-view').exists()).toBe(true)
      expect(wrapper.find(`[data-testid="${name}"]`).exists()).toBe(true)
      expect(mounts[name]).toHaveBeenCalledTimes(1)
    }

    wrapper.unmount()
  })

  it('remounts a shared page component when the route path changes', async () => {
    const mountPage = vi.fn()
    const SharedPage = page('shared-page', mountPage)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/auth/change-password', component: page('change-password', vi.fn()) },
        ...adminPaths.map(([path]) => ({
          path,
          component: AppLayout,
          children: [{ path: '', component: SharedPage }],
        })),
      ],
    })

    await router.push('/admin/students')
    await router.isReady()
    const wrapper = mountLayout(router)
    await flushPromises()
    await nextTick()
    expect(mountPage).toHaveBeenCalledTimes(1)

    await wrapper.find('.app-sidebar a[href="/admin/staff"]').trigger('click')
    await flushPromises()
    await nextTick()
    await finishRouteTransition(wrapper)

    expect(router.currentRoute.value.path).toBe('/admin/staff')
    expect(wrapper.find('[data-testid="shared-page"]').exists()).toBe(true)
    expect(mountPage).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('does not remount the page when only query parameters change', async () => {
    const mountPage = vi.fn()
    const SessionsPage = page('sessions-query', mountPage)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/auth/change-password', component: page('change-password', vi.fn()) },
        ...adminPaths.map(([path, name]) => ({
          path,
          component: AppLayout,
          children: [{ path: '', component: name === 'sessions' ? SessionsPage : page(name, vi.fn()) }],
        })),
      ],
    })

    await router.push('/admin/sessions')
    await router.isReady()
    const wrapper = mountLayout(router)
    await flushPromises()
    await nextTick()
    await router.push('/admin/sessions?class_id=QA-CLASS')
    await flushPromises()
    await nextTick()

    expect(wrapper.find('[data-testid="sessions-query"]').exists()).toBe(true)
    expect(mountPage).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('shows parent feedback beneath the admin Thêm sidebar section', async () => {
    const pinia = createPinia()
    useAuthStore(pinia).profile = { role: 'ADMIN' } as any
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        ...adminPaths.map(([path, name]) => ({
          path,
          component: AppLayout,
          children: [{ path: '', component: page(`nav-${name}`, vi.fn()) }],
        })),
        { path: '/admin/parent-feedback', component: AppLayout, children: [{ path: '', component: page('parent-feedback', vi.fn()) }] },
        { path: '/auth/change-password', component: page('change-password', vi.fn()) },
      ],
    })
    await router.push('/admin/parent-feedback')
    await router.isReady()
    const wrapper = mount(root, { global: { plugins: [pinia, router] } })
    await flushPromises()

    const groupLabels = wrapper.findAll('.app-sidebar .app-nav__group-trigger').map((trigger) => trigger.text())
    expect(groupLabels).toContain('Tổng kết tháng')
    expect(groupLabels).toContain('Thêm')
    expect(wrapper.find(`.app-sidebar a[href="${monthlySummaryPaths.classes}"]`).exists()).toBe(true)
    expect(wrapper.find(`.app-sidebar a[href="${monthlySummaryPaths.accountingOverview}"]`).exists()).toBe(true)
    expect(wrapper.find(`.app-sidebar a[href="${monthlySummaryPaths.cashFlow}"]`).exists()).toBe(true)
    expect(wrapper.find('.app-sidebar a[href="/admin/parent-feedback"]').text()).toContain('Phản hồi từ phụ huynh')
    expect(monthlySummaryScreens).toHaveLength(6)

    wrapper.unmount()
  })
})
