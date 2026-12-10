import { loadCustomerPortalContext } from '@/lib/customer/portal-data'
import CustomerMusicView from './customer-music-view'

export const metadata = {
  title: 'Music & Stems — Client Portal',
  description: 'Stream and download your verified project deliverables and audio takes.',
}

export default async function CustomerMusicPage() {
  const ctx = await loadCustomerPortalContext()

  return (
    <CustomerMusicView
      projects={ctx.projects}
      deliverables={ctx.deliverables}
      audioAnalyses={ctx.audioAnalyses}
    />
  )
}
