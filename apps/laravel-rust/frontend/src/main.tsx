import { createInertiaApp } from '@inertiajs/react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import Layout from './components/Layout'
import './styles.css'

type PageModule = { default: { layout?: (page: ReactNode) => ReactNode } }

createInertiaApp({
  resolve: (name) => {
    const pages = import.meta.glob<PageModule>('./pages/**/*.tsx', { eager: true })
    const page = pages[`./pages/${name}.tsx`]
    if (!page) throw new Error(`Unknown page: ${name}`)
    page.default.layout ??= (children: ReactNode) => <Layout>{children}</Layout>
    return page
  },
  setup({ el, App, props }) {
    createRoot(el).render(<App {...props} />)
  },
})
