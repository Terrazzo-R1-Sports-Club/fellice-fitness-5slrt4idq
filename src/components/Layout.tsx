/* Layout Component - A component that wraps the main content of the app
   - Use this file to add a header, footer, or other elements that should be present on every page
   - This component is used in the App.tsx file to wrap the main content of the app */

import { Link, Outlet, useLocation } from 'react-router-dom'

export default function Layout() {
  const { pathname } = useLocation()
  // O botão de acesso aparece SOMENTE nas páginas públicas (formulário e
  // agendamento). Nas áreas internas quem navega já está autenticado e usa o
  // menu da própria área.
  const paginaPublica = pathname === '/' || pathname === '/agendar'

  return (
    <main className="flex flex-col min-h-screen">
      <Outlet />
      {paginaPublica && (
        <Link
          to="/equipe"
          className="fixed bottom-4 right-4 z-40 rounded-full border border-orange-200 bg-white/95 px-4 py-2 text-xs font-bold text-orange-700 shadow-sm backdrop-blur transition hover:border-orange-400 hover:text-orange-800 dark:border-slate-700 dark:bg-slate-900/95 dark:text-orange-300"
          aria-label="Acesso da equipe"
        >
          Acesso da equipe
        </Link>
      )}
    </main>
  )
}
