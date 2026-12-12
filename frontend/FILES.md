# Frontend: what each file does

Next.js 15 App Router, React 19 and Tailwind, on port 3000. Every `/api/*` request is proxied to the backend.

## Root
| File | Purpose |
|---|---|
| `package.json` | Dependencies and scripts: dev, build, start, lint, typecheck, and `sync:domain`. |
| `next.config.mjs` | Standalone output, `/api/*` rewrite to `BACKEND_URL`, security headers. |
| `tsconfig.json` | TypeScript settings with the `@/*` → `src/*` alias. |
| `tailwind.config.ts` | Design tokens: colours as RGB CSS variables, fonts, radii, animations. |
| `postcss.config.mjs` | Runs Tailwind and Autoprefixer. |
| `eslint.config.mjs` | Lint rules (Next.js core-web-vitals and TypeScript). |
| `Dockerfile` | Production image: builds the standalone server and runs `node server.js`. |
| `.env.example` | `BACKEND_URL`, the address of the API. |
| `.gitignore` | Keeps node_modules and `.next` out of git. |
| `public/.gitkeep` | Keeps the static-assets folder in git. |

## src/
| File | Purpose |
|---|---|
| `middleware.ts` | Sends visitors without a session cookie from app pages to `/login`. |
| `types.d.ts` | Lets TypeScript accept `.css` imports. |

### src/app/ (routes)
| File | Purpose |
|---|---|
| `layout.tsx` | Root HTML shell: fonts, metadata, global providers. |
| `page.tsx` | Public landing page with live catalogue stats. |
| `globals.css` | Theme variables (light and dark), base styles, utility classes. |
| `icon.svg` | Favicon. |
| `error.tsx` | Top-level error screen with a retry button. |
| `not-found.tsx` | 404 page. |
| `(auth)/layout.tsx` | Centred split layout for the auth pages. |
| `(auth)/login/page.tsx` | Log-in page. |
| `(auth)/register/page.tsx` | Sign-up page. |
| `(app)/layout.tsx` | Signed-in shell: loads the user and workspace, renders the sidebar and tabs. |
| `(app)/loading.tsx` | Skeleton shown while an app page loads. |
| `(app)/error.tsx` | Error screen inside the app shell. |
| `(app)/dashboard/page.tsx` | Overview: ECTS, grade, profile completeness, top matches, next actions. |
| `(app)/documents/page.tsx` | Upload IELTS, transcripts and other files, then review the extracted data. |
| `(app)/profile/page.tsx` | Edit academic background, test scores and preferences. |
| `(app)/matches/page.tsx` | Programmes ranked by fit, with filters. |
| `(app)/gaps/page.tsx` | ECTS, subject-area and test gaps, per programme or across all programmes. |
| `(app)/universities/page.tsx` | Searchable list of all 213 universities. |
| `(app)/universities/[slug]/page.tsx` | One university: facts, programmes, admission-page link. |
| `(app)/applications/page.tsx` | Shortlist and application tracker. |
| `(app)/assistant/page.tsx` | AI admissions assistant chat. |
| `(app)/settings/page.tsx` | Account, data export and account deletion. |
| `(app)/admin/page.tsx` | Admin: portal-change monitor and Notion sync controls. |

### src/components/
| File | Purpose |
|---|---|
| `app-shell.tsx` | Sidebar, tab navigation, mobile drawer and user menu. |
| `ui.tsx` | Shared primitives: Button, Card, Input, Badge, Progress, Empty state and others. |
| `logo.tsx` | Kompass wordmark and logo. |
| `providers.tsx` | Client-side context providers (toasts). |
| `toast.tsx` | Toast notifications. |
| `reveal.tsx` | Fade and slide-in animation on scroll (motion). |
| `auth-form.tsx` | Shared log-in and sign-up form with validation and errors. |
| `documents-client.tsx` | Drag-and-drop upload, extraction review, and the "apply to profile" action. |
| `profile-form.tsx` | Editable profile form, including the course list. |
| `matches-client.tsx` | Interactive match list with filters and a detail drawer. |
| `match-badge.tsx` | Coloured badge for strong, eligible, gaps or unlikely. |
| `gap-selector.tsx` | Picks a programme and shows its gap breakdown. |
| `universities-client.tsx` | Search and filter for the university catalogue. |
| `applications-client.tsx` | Shortlist board: status changes, notes, removal. |
| `assistant-client.tsx` | Chat UI with streaming replies and suggested questions. |
| `settings-client.tsx` | Log out, export data, delete account. |
| `admin-client.tsx` | Portal-change table with "check now" and "sync Notion" buttons. |

### src/lib/
| File | Purpose |
|---|---|
| `api.ts` | Server-only fetch helpers that forward the user's cookie to the backend. |
| `client.ts` | Browser fetch helper for mutations (JSON in and out, error toasts). |
| `types.ts` | TypeScript shapes of every API response. |
| `views.ts` | Turns raw matches into display-ready list items. |
| `domain/academics.ts` | Copy of the backend's ECTS and grade maths, for instant previews in the UI. |
| `domain/areas.ts` | Copy of the backend's subject-area classifier. |
| `domain/facts.ts` | Copy of the backend's admission facts. |
| `domain/matching.ts` | Copy of the backend's matching types and helpers. |

> Run `npm run sync:domain` to refresh `lib/domain/` from `../backend/src/domain/` after editing the backend.
