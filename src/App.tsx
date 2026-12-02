/* Main App Component - Handles routing (using react-router-dom), query client and other providers - use this file to add all routes */
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ThemeProvider } from '@/components/ThemeProvider'
import Index from './pages/Index'
import Queue from './pages/Queue'
import Agendar from './pages/Agendar'
import Visao from './pages/Visao'
import Funil from './pages/Funil'
import Dashboard from './pages/Dashboard'
import Saude from './pages/Saude'
import RecuperarSenha from './pages/RecuperarSenha'
import ResetarSenha from './pages/ResetarSenha'
import NotFound from './pages/NotFound'
import EquipeLogin from './pages/EquipeLogin'
import EquipePainel from './pages/EquipePainel'
import Layout from './components/Layout'
import ProtegerArea from './components/ProtegerArea'

// ONLY IMPORT AND RENDER WORKING PAGES, NEVER ADD PLACEHOLDER COMPONENTS OR PAGES IN THIS FILE
// AVOID REMOVING ANY CONTEXT PROVIDERS FROM THIS FILE (e.g. TooltipProvider, Toaster, Sonner)

const App = () => (
  <ThemeProvider defaultTheme="system">
    <BrowserRouter>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Index />} />
            <Route path="/agendar" element={<Agendar />} />
            {/* Área da equipe: login único e painel de menus por perfil */}
            <Route path="/equipe" element={<EquipeLogin />} />
            <Route path="/equipe/painel" element={<EquipePainel />} />
            {/* Áreas internas — guarda de navegação; o servidor confere de novo */}
            <Route
              path="/fila"
              element={
                <ProtegerArea>
                  <Queue />
                </ProtegerArea>
              }
            />
            <Route
              path="/visao"
              element={
                <ProtegerArea>
                  <Visao />
                </ProtegerArea>
              }
            />
            <Route
              path="/funil"
              element={
                <ProtegerArea>
                  <Funil />
                </ProtegerArea>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtegerArea>
                  <Dashboard />
                </ProtegerArea>
              }
            />
            <Route
              path="/saude"
              element={
                <ProtegerArea>
                  <Saude />
                </ProtegerArea>
              }
            />
            <Route path="/recuperar-senha" element={<RecuperarSenha />} />
            <Route path="/resetar-senha" element={<ResetarSenha />} />
            {/* ADD ALL CUSTOM ROUTES MUST BE ADDED HERE */}
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </TooltipProvider>
    </BrowserRouter>
  </ThemeProvider>
)

export default App
