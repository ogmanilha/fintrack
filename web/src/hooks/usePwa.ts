import { useSyncExternalStore } from 'react'
import { canInstall, isStandalone, subscribeInstall } from '@/lib/pwa'

export const useCanInstall = () => useSyncExternalStore(subscribeInstall, canInstall, () => false)

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true)

export const useStandalone = () => useSyncExternalStore(subscribeInstall, isStandalone, () => false)
