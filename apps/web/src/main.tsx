import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.js";
import { initTheme } from "./state/theme.js";
import { armReminders, rearmOnVisibility } from "./data/notifications.js";
import { initAutoSync } from "./data/sync.js";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles/globals.css";

initTheme();
initAutoSync();
void armReminders().catch(() => {});
rearmOnVisibility();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
