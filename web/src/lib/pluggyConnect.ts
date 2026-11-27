/**
 * Abre o widget Pluggy Connect (carregado só quando usado).
 * `window.__FT_PLUGGY_CONNECT__` permite substituir o widget nos testes E2E.
 */
interface ConnectOptions {
  connectToken: string
  includeSandbox: boolean
  /** Modo de atualização: renovar consentimento de uma conexão existente */
  updateItem?: string
  onSuccess: (data: { item: { id: string } }) => void
  onError: (error: { message: string }) => void
  onClose?: () => void
}

type ConnectInstance = { init: () => Promise<void> }
type ConnectCtor = new (props: Record<string, unknown>) => ConnectInstance

declare global {
  interface Window {
    __FT_PLUGGY_CONNECT__?: ConnectCtor
  }
}

export async function openPluggyConnect(options: ConnectOptions) {
  const Ctor = window.__FT_PLUGGY_CONNECT__ ?? ((await import('pluggy-connect-sdk')).PluggyConnect as unknown as ConnectCtor)
  const widget = new Ctor({
    connectToken: options.connectToken,
    includeSandbox: options.includeSandbox,
    updateItem: options.updateItem,
    countries: ['BR'],
    onSuccess: options.onSuccess,
    onError: options.onError,
    onClose: options.onClose,
  })
  await widget.init()
}
