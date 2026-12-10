import type { Metadata } from 'next'
import JourneyClient from './JourneyClient'

export const metadata: Metadata = { title: 'رحلتي' }

export default function JourneyPage() {
  return <JourneyClient />
}
