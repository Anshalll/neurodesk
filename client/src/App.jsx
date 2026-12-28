import React, { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, useNavigate, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import Dashboard from './components/Dashboard';
import NoteEditor from './components/NoteEditor';
import CreateSkillModal from './components/CreateSkillModal';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import UserProfilePage from './pages/UserProfilePage';
import { AuthProvider, useAuth } from './context/AuthContext';
import { apiFetch } from './utils/api';
import { GoogleOAuthProvider } from '@react-oauth/google';

const HomePage = lazy(() => import('./pages/HomePage'));
const PricingPage = lazy(() => import('./pages/PricingPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));

// ─── Protected Route wrapper ────────────────────────────────────────────────
function ProtectedRoute({ children }) {
  const { user, initialChecking } = useAuth();
  if (initialChecking) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-[#0e0e11]">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

// ─── Public-only Route (redirect logged-in users to /) ──────────────────────
function PublicRoute({ children }) {
  const { user, initialChecking } = useAuth();
  if (initialChecking) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-[#0e0e11]">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
}

// ─── Main app content (authenticated) ───────────────────────────────────────
function AppContent() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [skills, setSkills] = useState([]);
  const [skillsLoaded, setSkillsLoaded] = useState(false);
  const [streak, setStreak] = useState({
    current_streak: 0,
    longest_streak: 0,
    active_today: false,
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const debounceTimers = useRef({});
  const pendingStreakUpdates = useRef(new Set());

  // Sync skills and notes from MySQL on authentication
  useEffect(() => {
    if (!user) return;
    let isMounted = true;

    async function fetchSkillsFromBackend() {
      try {
        const res = await apiFetch('/api/skills', {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
        });
        if (res.ok) {
          const data = await res.json();
          if (isMounted && Array.isArray(data.skills)) {
            setSkills(data.skills);
          }
        } else {
          console.warn(`Could not fetch skills (status ${res.status}).`);
        }
      } catch (err) {
        console.error('Could not fetch skills from MySQL backend:', err);
      } finally {
        if (isMounted) setSkillsLoaded(true);
      }
    }

    fetchSkillsFromBackend();

    return () => {
      isMounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    let isMounted = true;
    apiFetch('/api/learning/streak')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Could not load learning streak (status ${response.status}).`);
        }
        return response.json();
      })
      .then((data) => {
        if (isMounted) setStreak(data.streak);
      })
      .catch((error) => console.error('Could not load learning streak:', error));
    return () => {
      isMounted = false;
    };
  }, [user]);

  const handleCreateSkill = async (newSkill, onRoadmapModule) => {
    const res = await apiFetch('/api/skills/roadmap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(newSkill),
    });
    if (!res.ok) {
      const data = await res.json();
      const error = new Error(data.error || `Roadmap request failed (status ${res.status}).`);
      error.code = data.code;
      throw error;
    }
    if (!res.body) {
      throw new Error('The server did not start the roadmap stream.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let roadmapComplete = false;
    let skillCreated = false;
    const handleEvent = (record) => {
      const payload = record
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (!payload) return;

      const event = JSON.parse(payload);
      if (event.type === 'skill' && event.skill) {
        skillCreated = true;
        setSkills((prev) => [event.skill, ...prev.filter((skill) => skill.id !== event.skill.id)]);
      } else if (event.type === 'module' && event.module) {
        setSkills((prev) => prev.map((skill) => (
          skill.id === newSkill.id
            ? { ...skill, subtopics: [...(skill.subtopics || []), event.module] }
            : skill
        )));
        onRoadmapModule(event.module);
      } else if (event.type === 'error') {
        const error = new Error(event.message || 'Roadmap generation failed.');
        error.code = event.code;
        throw error;
      } else if (event.type === 'done') {
        roadmapComplete = true;
        window.dispatchEvent(new Event('ai-usage-updated'));
      }
    };

    try {
      let streamEnded = false;
      while (!streamEnded) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const records = buffer.split(/\r?\n\r?\n/);
        buffer = records.pop() || '';
        records.forEach(handleEvent);
        streamEnded = done;
      }
      if (buffer.trim()) handleEvent(buffer);
    } finally {
      reader.releaseLock();
    }

    if (!skillCreated) {
      throw new Error('The server did not create the skill workspace.');
    }
    if (!roadmapComplete) {
      throw new Error('The roadmap stream ended before generation completed.');
    }
    navigate(`/workspace/${newSkill.id}`);
  };

  const handleUpdateSkill = (skillId, updatedSkill) => {
    const previousSkill = skills.find((item) => item.id === skillId);
    const previousCompletedIds = new Set(
      (previousSkill?.subtopics || [])
        .filter((note) => note.completed)
        .map((note) => note.id)
    );
    const completedNewNote = (updatedSkill.subtopics || []).some(
      (note) => note.completed && !previousCompletedIds.has(note.id)
    );
    if (completedNewNote) {
      (updatedSkill.subtopics || []).forEach((note) => {
        if (note.completed && !previousCompletedIds.has(note.id)) {
          pendingStreakUpdates.current.add(`${skillId}:${note.id}`);
        }
      });
    }

    // 1. Optimistic update immediately for fluid, responsive typing in NoteEditor
    setSkills((prev) => prev.map((s) => (s.id === skillId ? { ...updatedSkill } : s)));

    // 2. Debounced save to MySQL
    if (debounceTimers.current[skillId]) {
      clearTimeout(debounceTimers.current[skillId]);
    }

    debounceTimers.current[skillId] = setTimeout(async () => {
      try {
        const response = await apiFetch(`/api/skills/${encodeURIComponent(skillId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(updatedSkill),
        });
        if (!response.ok) {
          throw new Error(`Skill update failed (status ${response.status}).`);
        }
        const hasPendingStreakUpdate = Array.from(pendingStreakUpdates.current)
          .some((key) => key.startsWith(`${skillId}:`));
        if (hasPendingStreakUpdate) {
          const streakResponse = await apiFetch('/api/learning/streak');
          if (!streakResponse.ok) {
            throw new Error(`Could not refresh learning streak (status ${streakResponse.status}).`);
          }
          const streakData = await streakResponse.json();
          setStreak(streakData.streak);
          pendingStreakUpdates.current.forEach((key) => {
            if (key.startsWith(`${skillId}:`)) {
              pendingStreakUpdates.current.delete(key);
            }
          });
        }
      } catch (err) {
        console.error('Failed to sync note/skill update to MySQL:', err);
      }
    }, 400);
  };

  const handleDeleteSkill = async (skillId) => {
    if (window.confirm('Are you sure you want to delete this skill workspace?')) {
      setSkills((prev) => prev.filter((s) => s.id !== skillId));

      try {
        await apiFetch(`/api/skills/${encodeURIComponent(skillId)}`, {
          method: 'DELETE',
          credentials: 'include',
        });
      } catch (err) {
        console.error('Failed to delete skill in MySQL:', err);
      }
    }
  };

  const handleResetDemoData = async () => {
    if (window.confirm('Reset all workspaces to default demo data?')) {
      try {
        const res = await apiFetch('/api/skills/reset', {
          method: 'POST',
          credentials: 'include',
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.skills)) {
            setSkills(data.skills);
            return;
          }
          console.error('Failed to reset demo data: the server returned an invalid response.');
        } else {
          console.error(`Failed to reset demo data (status ${res.status}).`);
        }
      } catch (err) {
        console.error('Failed to reset demo data in MySQL:', err);
      }
    }
  };

  return (
    <div className="min-h-screen text-[#f4f4f5] flex flex-col font-sans selection:bg-indigo-500/30 selection:text-indigo-200">
      <Routes>
        <Route
          path="/"
          element={
            <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#0d0e13]"><div className="h-7 w-7 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" /></div>}>
              <HomePage />
            </Suspense>
          }
        />
        <Route
          path="/pricing"
          element={
            <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#0d0e13]"><div className="h-7 w-7 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" /></div>}>
              <PricingPage />
            </Suspense>
          }
        />
        <Route
          path="/about"
          element={
            <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#0d0e13]"><div className="h-7 w-7 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" /></div>}>
              <AboutPage />
            </Suspense>
          }
        />

        {/* ── Learning dashboard ────────────────────────────────────────── */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <div className="h-screen flex flex-col overflow-hidden relative">
                {/* Ambient gradient background */}
                <div className="absolute inset-0 bg-[#0e0e11] pointer-events-none">
                  <div className="absolute top-0 left-0 w-[600px] h-[600px] bg-indigo-600/10 rounded-full blur-[180px]" />
                  <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-violet-600/8 rounded-full blur-[150px]" />
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-indigo-900/5 rounded-full blur-[120px]" />
                </div>

                {/* Content layer */}
                <div className="relative z-10 flex flex-col h-full">
                  <Navbar
                    searchTerm={searchTerm}
                    setSearchTerm={setSearchTerm}
                    onOpenCreateModal={() => setIsCreateModalOpen(true)}
                    skillsCount={skills.length}
                  />
                  <div className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 w-full overflow-hidden">
                    <Dashboard
                      skills={skills}
                      streak={streak}
                      onDeleteSkill={handleDeleteSkill}
                      onUpdateSkill={handleUpdateSkill}
                      onOpenCreateModal={() => setIsCreateModalOpen(true)}
                      onResetDemoData={handleResetDemoData}
                      searchTerm={searchTerm}
                      setSearchTerm={setSearchTerm}
                    />
                  </div>
                </div>
              </div>
            </ProtectedRoute>
          }
        />

        {/* ── Workspace (Note Editor) Route ──────────────────────────────── */}
        <Route
          path="/workspace/:skillId"
          element={
            <ProtectedRoute>
              <NoteEditor
                skills={skills}
                skillsLoading={!skillsLoaded}
                onUpdateSkill={handleUpdateSkill}
              />
            </ProtectedRoute>
          }
        />

        {/* ── Profile Route ──────────────────────────────────────────────── */}
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <UserProfilePage skills={skills} />
            </ProtectedRoute>
          }
        />

        {/* ── Auth Routes (public only) ──────────────────────────────────── */}
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />
        <Route
          path="/register"
          element={
            <PublicRoute>
              <RegisterPage />
            </PublicRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicRoute>
              <ForgotPasswordPage />
            </PublicRoute>
          }
        />

        {/* ── Catch-all ─────────────────────────────────────────────────── */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {/* Create Skill Workspace Modal (only relevant on the dashboard) */}
      <CreateSkillModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreateSkill={handleCreateSkill}
      />
    </div>
  );
}

// ─── Root ────────────────────────────────────────────────────────────────────
export default function App() {
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  return (
    <BrowserRouter>
      <AuthProvider>
        {googleClientId ? (
          <GoogleOAuthProvider clientId={googleClientId}>
            <AppContent />
          </GoogleOAuthProvider>
        ) : (
          <AppContent />
        )}
      </AuthProvider>
    </BrowserRouter>
  );
}
