"use client";

import { useEffect } from "react";

export function ThemeScript() {
  const script = `(function(){try{var d=document.documentElement;var t=localStorage.getItem('orvyx-theme');if(t==='ivory'||t==='obsidian')d.dataset.theme=t;var a=localStorage.getItem('orvyx-accent');if(a==='violet'||a==='ice'||a==='aurora')d.dataset.accent=a;if(localStorage.getItem('orvyx-reduced-motion')==='1')d.dataset.reducedMotion='true';}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const timer = window.setTimeout(() => {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}

/** Persiste aparência e aplica imediatamente, sem recarregar a página. */
export function applyAppearance(theme: "obsidian" | "ivory", accent: "violet" | "ice" | "aurora", reducedMotion: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.accent = accent;
  if (reducedMotion) root.dataset.reducedMotion = "true";
  else delete root.dataset.reducedMotion;
  try {
    localStorage.setItem("orvyx-theme", theme);
    localStorage.setItem("orvyx-accent", accent);
    localStorage.setItem("orvyx-reduced-motion", reducedMotion ? "1" : "0");
  } catch {
    // localStorage indisponível: a aparência continua aplicada nesta sessão.
  }
}
