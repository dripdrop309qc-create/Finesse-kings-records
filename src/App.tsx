import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { StudioProvider } from './context/StudioContext';
import { AIAssistantPage } from './pages/AIAssistantPage';
import { BeatLibraryPage } from './pages/BeatLibraryPage';
import { HomePage } from './pages/HomePage';
import { MultitrackMixerPage } from './pages/MultitrackMixerPage';
import { MusicVideoPage } from './pages/MusicVideoPage';
import { PitchStudioPage } from './pages/PitchStudioPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { RecordingStudioPage } from './pages/RecordingStudioPage';
import { SettingsPage } from './pages/SettingsPage';
import { VocalPresetsPage } from './pages/VocalPresetsPage';

export default function App() {
  return (
    <BrowserRouter>
      <StudioProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/studio" element={<RecordingStudioPage />} />
            <Route path="/pitch" element={<PitchStudioPage />} />
            <Route path="/mixer" element={<MultitrackMixerPage />} />
            <Route path="/presets" element={<VocalPresetsPage />} />
            <Route path="/beats" element={<BeatLibraryPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/ai" element={<AIAssistantPage />} />
            <Route path="/video" element={<MusicVideoPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </StudioProvider>
    </BrowserRouter>
  );
}
