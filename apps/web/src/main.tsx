import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.js";
import { initTheme } from "./state/theme.js";
import { armReminders, rearmOnVisibility } from "./data/notifications.js";
import "./styles.css";

initTheme();
void armReminders().catch(() => {});
rearmOnVisibility();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
