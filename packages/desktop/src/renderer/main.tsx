import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AbacusApp } from "@/abacus/AbacusApp.js";
import { BrowserApp } from "@/abacus/views/BrowserPane.js";
import { PetApp } from "@/abacus/views/PetApp.js";
import "@/abacus/abacus.css";

const root = document.getElementById("root");
if (!root) throw new Error("the window has no #root element");
/** Windows that show one part of the app load this renderer with its name in the hash. */
const parts: Record<string, () => ReactNode> = { "#browser": BrowserApp, "#pet": PetApp };
const App = parts[window.location.hash] ?? AbacusApp;
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
