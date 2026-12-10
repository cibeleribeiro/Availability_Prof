import { useEffect, useState } from 'react';
import {
  CalendarClock,
  Cloud,
  GraduationCap,
  HardDrive,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { type TeacherRecord } from './data/schedules';
import { isFirebaseConfigured, subscribeTeachers } from './services/storage';
import { TeacherPortal } from './components/TeacherPortal';
import { AdminDashboard } from './components/AdminDashboard';

type AppMode = 'teacher' | 'admin';

const ADMIN_SESSION_KEY = 'gradedocente_admin_unlocked';

export default function App() {
  const [mode, setMode] = useState<AppMode>('teacher');
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [editingTeacher, setEditingTeacher] = useState<TeacherRecord | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(
    () => sessionStorage.getItem(ADMIN_SESSION_KEY) === '1'
  );
  const [logoutNotice, setLogoutNotice] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeTeachers(
      (list) => {
        setTeachers(list);
        setSyncError(null);
      },
      (err) => {
        setSyncError(`Erro ao sincronizar com o Firebase: ${err.message}`);
      }
    );
    return unsubscribe;
  }, []);

  function handleAdminLogin() {
    sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
    setIsAdminAuthenticated(true);
    setLogoutNotice(false);
  }

  function handleAdminLogout() {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    setIsAdminAuthenticated(false);
    setEditingTeacher(null);
    setLogoutNotice(true);
    setTimeout(() => setLogoutNotice(false), 4000);
  }

  function handleAdminEditTeacher(teacher: TeacherRecord) {
    setEditingTeacher(teacher);
    setMode('teacher');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md no-print">
        <div
          className={`mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 ${
            mode === 'admin' ? 'max-w-[1440px]' : 'max-w-6xl'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900 leading-none">
                GradeDocente
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 hidden sm:block">
                Disponibilidade de Horários • Infantil, Fund. I e Fund. II
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Indicador Local vs Nuvem */}
            <span
              title={
                isFirebaseConfigured
                  ? 'Sincronizado em nuvem via Firebase Firestore'
                  : 'Salvamento local no navegador (configure .env para ativar Firebase)'
              }
              className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                isFirebaseConfigured
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              {isFirebaseConfigured ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  Nuvem ativa
                </>
              ) : (
                <>
                  <HardDrive className="h-3.5 w-3.5" />
                  Modo local
                </>
              )}
            </span>

            {/* Alternador Professor / Coordenação */}
            <nav className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
              <button
                type="button"
                onClick={() => setMode('teacher')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'teacher'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" />
                <span>Professor</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingTeacher(null);
                  setMode('admin');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'admin'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Coordenação</span>
                {isAdminAuthenticated && (
                  <span
                    title="Coordenação logada"
                    className="h-2 w-2 rounded-full bg-emerald-500"
                  />
                )}
              </button>
            </nav>

            {/* Botão global de logout da coordenação */}
            {isAdminAuthenticated && (
              <button
                type="button"
                onClick={handleAdminLogout}
                title="Deslogar da área da coordenação"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main
        className={`mx-auto w-full flex-1 px-4 sm:px-6 py-6 sm:py-8 print-container ${
          mode === 'admin' ? 'max-w-[1440px]' : 'max-w-6xl'
        }`}
      >
        {syncError && (
          <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {syncError}
          </div>
        )}

        {logoutNotice && (
          <div className="mb-5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700 shadow-2xs">
            Sessão da coordenação encerrada com sucesso.
          </div>
        )}

        {mode === 'teacher' ? (
          <TeacherPortal
            key={editingTeacher?.id ?? 'new'}
            existingTeachers={teachers}
            editingTeacher={editingTeacher}
            editSource={editingTeacher ? 'admin' : 'teacher'}
            onCancelExternalEdit={() => setEditingTeacher(null)}
          />
        ) : (
          <AdminDashboard
            teachers={teachers}
            isAuthenticated={isAdminAuthenticated}
            onLogin={handleAdminLogin}
            onLogout={handleAdminLogout}
            onEditTeacher={handleAdminEditTeacher}
          />
        )}
      </main>

      {/* Rodapé */}
      <footer className="border-t border-slate-200/80 bg-white py-4 text-center text-xs text-slate-400 no-print">
        GradeDocente — Sistema de Gestão de Disponibilidade Docente (Segunda a Sexta)
      </footer>
    </div>
  );
}
