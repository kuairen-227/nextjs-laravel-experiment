import { createInertiaApp, router } from '@inertiajs/react'
import { createRoot } from 'react-dom/client'
import { createElement, type ComponentType, type ReactNode } from 'react'
import Layout, { csrf } from './Layout'
import '../css/app.css'

type PageModule = {
  default: ComponentType & { layout?: (page: ReactNode) => ReactNode }
}

const pages = import.meta.glob<PageModule>('./Pages/**/*.tsx')

// Goravel's VerifyCsrfToken middleware reads the X-CSRF-TOKEN header.
router.on('before', (event) => {
  event.detail.visit.headers = { ...event.detail.visit.headers, 'X-CSRF-TOKEN': csrf.token }
})

createInertiaApp({
  progress: false,
  title: (title) => (title ? `${title} · Issue Tracker` : 'Issue Tracker'),
  resolve: async (name) => {
    const page = pages[`./Pages/${name}.tsx`]
    if (!page) throw new Error(`Page not found: ${name}`)
    const module = await page()
    module.default.layout = module.default.layout ?? ((page) => createElement(Layout, null, page))
    return module.default
  },
  setup({ el, App, props }) {
    createRoot(el).render(createElement(App, props))
  },
})
