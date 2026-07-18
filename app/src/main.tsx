import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { initAutopilot } from "./demo/autopilot.ts";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// No-op unless VITE_DEMO_AUTOPILOT=1 or ?demo=1 — see src/demo/autopilot.ts.
initAutopilot();
