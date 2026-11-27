/** Web Push no navegador: assinatura via service worker + registro na API. */
import { api } from './api'

const ACTIVE_KEY = 'ft-push-active'

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Há service worker registrado (produção) e o navegador suporta push? */
export async function pushSupported() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return false
  return Boolean(await navigator.serviceWorker.getRegistration())
}

export async function serverPushKey() {
  const { data } = await api.get<{ enabled: boolean; publicKey: string | null }>('/push/public-key')
  return data.enabled ? data.publicKey : null
}

export async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function enablePush(publicKey: string) {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Permissão de notificações negada pelo navegador')
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }))
  await api.post('/push/subscriptions', { ...sub.toJSON(), userAgent: navigator.userAgent.slice(0, 300) })
  setPushActive(true)
}

export async function disablePush() {
  const sub = await currentSubscription()
  if (sub) {
    await api.delete('/push/subscriptions', { data: { endpoint: sub.endpoint } }).catch(() => undefined)
    await sub.unsubscribe()
  }
  setPushActive(false)
}

export function isPushActive() {
  try {
    return localStorage.getItem(ACTIVE_KEY) === '1'
  } catch {
    return false
  }
}

function setPushActive(active: boolean) {
  try {
    localStorage.setItem(ACTIVE_KEY, active ? '1' : '0')
  } catch {
    /* storage indisponível */
  }
}
