import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { ToastProvider } from "./components/Toast";
import { LanguageProvider } from "./lib/i18n";
import { ThemeProvider } from "./lib/theme";
import { Today } from "./pages/Today";
import { Scan } from "./pages/Scan";
import { Processing } from "./pages/Processing";
import { Review } from "./pages/Review";
import { Meds } from "./pages/Meds";
import { Chat } from "./pages/Chat";
import { Settings } from "./pages/Settings";

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <BrowserRouter>
          <ToastProvider>
            <Routes>
              <Route element={<AppLayout />}>
                <Route path="/" element={<Today />} />
                <Route path="/scan" element={<Scan />} />
                <Route path="/meds" element={<Meds />} />
                {/* History merged into Meds (2026-07-16). Redirect keeps old links alive. */}
                <Route path="/history" element={<Navigate to="/meds" replace />} />
                <Route path="/chat" element={<Chat />} />
                <Route path="/settings" element={<Settings />} />
              </Route>
              {/* Full-screen flows — no tab bar */}
              <Route path="/processing/:id" element={<Processing />} />
              <Route path="/review/:id" element={<Review />} />
            </Routes>
          </ToastProvider>
        </BrowserRouter>
      </LanguageProvider>
    </ThemeProvider>
  );
}
