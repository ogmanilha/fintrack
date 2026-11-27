// Aplica o tema salvo antes do React carregar (evita piscar claro→escuro).
// Arquivo separado (não inline) para funcionar com a Content-Security-Policy da API.
try {
  var t = localStorage.getItem('ft-theme')
  if (t === 'dark' || (!t && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark')
} catch (e) {}
