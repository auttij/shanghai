import { html } from 'hono/html'

/** Drawn here, because Windows does not show flag emoji. */
export const flags = {
  en: html`<svg viewBox="0 0 60 36" aria-hidden="true">
    <clipPath id="uk"><path d="M30 18h30v18zM30 18v18H0zM30 18H0V0zM30 18V0h30z" /></clipPath>
    <path fill="#012169" d="M0 0h60v36H0z" />
    <path stroke="#fff" stroke-width="7" d="M0 0l60 36M60 0L0 36" />
    <path stroke="#c8102e" stroke-width="5" clip-path="url(#uk)" d="M0 0l60 36M60 0L0 36" />
    <path stroke="#fff" stroke-width="12" d="M30 0v36M0 18h60" />
    <path stroke="#c8102e" stroke-width="7" d="M30 0v36M0 18h60" />
  </svg>`,
  fi: html`<svg viewBox="0 0 60 36" aria-hidden="true">
    <path fill="#fff" d="M0 0h60v36H0z" />
    <path fill="#002f6c" d="M16 0h10v36H16zM0 13h60v10H0z" />
  </svg>`,
}
