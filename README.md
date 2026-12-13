# Smart Meeting Assistant

An AI-powered meeting intelligence platform for recording, transcribing, analyzing, and collaborating on meetings. Built with **React**, **TypeScript**, **Tailwind CSS**, **Express**, **Google Gemini AI**, **Supabase**, **Google Calendar API**, and optional **Redis / BullMQ** background processing.

---

## Features

### Capture & Transcription
- **Live Recording & Real-Time Transcription**: Browser microphone capture (`MediaRecorder` + Web Audio API waveform metering) paired with Web Speech API live speech-to-text and configurable default language.
- **Audio File Upload**: Upload pre-recorded meetings (`.mp3`, `.wav`, `.webm`, `.m4a`, `.ogg`) to Supabase Storage for automatic speaker-diarized transcription and analysis via **Gemini Multimodal AI**.
- **Transcript Import & Paste**: Paste meeting notes or import `.txt` / `.vtt` / `.srt` transcripts directly for instant AI analysis.
- **Offline Recording & Auto-Sync**: IndexedDB (`idb`) offline persistence automatically syncs recordings and triggers AI analysis when network connectivity is restored.

### AI Intelligence (Google Gemini)
- **Structured Summaries**: Executive summary, detailed multi-paragraph notes, and key takeaways.
- **Action Items Extraction & Management**: Priority-grouped tasks (`high`, `medium`, `low`) with assignees, due dates, status tracking (`pending`, `in-progress`, `completed`), manual creation, and deletion.
- **Decisions, Topics & Sentiment**: Consensus tracking (`unanimous`, `majority`, `contested`), topic relevance scoring, and sentiment polarity/magnitude meter.
- **Ask AI (Meeting Chat)**: Grounded conversational Q&A over any meeting's transcript, summary, and action items (draft follow-up emails, list blockers, or summarize for Slack).

### Playback, Collaboration & Sharing
- **Interactive Waveform Player**: `wavesurfer.js` audio playback with variable speed (`1x`–`2x`), ±10s skip, and timestamped transcript seek.
- **Editable Transcript & Speaker Renaming**: Inline segment text editing and global speaker label renaming.
- **Real-Time Comments & Reactions**: Threaded discussions with `@mentions`, emoji reactions, and audio timestamp links via Supabase Realtime.
- **Granular Access Control**: `Private`, `Team`, `Organization`, and `Public` visibility with user-level sharing and team/organization workspaces + email invitations.

### Productivity, Calendar & Export
- **Meetings Library (`/meetings`)**: Filterable and sortable meeting hub with grid/list views and action-item completion tracking.
- **Analytics Dashboard**: KPI metrics for total meetings, recorded hours, action-item completion rate, average sentiment, and open tasks checklist.
- **Google Calendar Integration**: OAuth2 calendar sync, date-highlighted event calendar, one-click meeting creation from calendar events, follow-up scheduling with Google Meet links, meeting templates, and recurring schedules.
- **Multi-Format Export & GDPR Tools**: Export meetings as **PDF**, **Markdown (`.md`)**, **Text (`.txt`)**, or **JSON**, plus full user data export and account deletion.
- **Light / Dark Theme & PWA Support**: System-aware theme switcher and installable Progressive Web App (`vite-plugin-pwa`).

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, Radix UI, Zustand, React Router, WaveSurfer.js, Lucide Icons, IndexedDB (`idb`) |
| **Backend** | Node.js, Express 5, TypeScript, Google Generative AI (`@google/generative-ai`), Googleapis, BullMQ, ioredis, jsPDF, Winston, Zod |
| **Database & Auth** | Supabase (PostgreSQL, Row Level Security, Storage, Realtime, Full-Text Search Materialized View) |
| **Infrastructure** | Docker Compose (Redis 7), Sentry (optional), PostHog (optional), Resend / Nodemailer (optional) |

---

## Project Structure

```text
Smart-Meeting-Assistant/
├── backend/
│   ├── src/
│   │   ├── config/          # Redis TCP probe & BullMQ connection config
│   │   ├── lib/             # Cache (Redis + in-memory fallback), Logger, Sentry, Supabase admin
│   │   ├── middleware/      # Performance monitoring middleware
│   │   ├── queues/          # BullMQ AI, Export & Email workers (with inline fallback)
│   │   ├── routes/          # AI, Meetings, Calendar, Export, Invitations, Jobs, Search, Health
│   │   └── services/        # Gemini AI, Google Calendar, Export, Invitation, Search services
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/      # Layout, ThemeProvider, Recording, Meeting, Calendar, Comments, Teams, UI
│   │   ├── hooks/           # Audio recorder, Web Worker, Speech Recognition, Job Status, Network
│   │   ├── lib/             # Supabase client, IndexedDB, Analytics, Sentry, Web Vitals
│   │   ├── pages/           # Dashboard, Meetings, NewMeeting, MeetingDetail, CalendarPage, Settings, Login
│   │   ├── services/        # Offline sync, Auto-scheduler, Client AI queue
│   │   ├── stores/          # Zustand stores (auth, meeting, calendar, organization, comment)
│   │   └── types/           # Shared TypeScript interfaces
│   └── package.json
├── supabase/
│   ├── schema.sql
│   ├── storage.sql
│   └── migrations/          # Schema alignment & sharing migrations
└── docker-compose.yml       # Optional Redis service for BullMQ background workers
```

---

## Getting Started

### Prerequisites
- **Node.js** v18+ and **npm**
- A **Supabase** project (URL, Anon Key, and Service Role Key)
- A **Google Gemini API Key** (`GEMINI_API_KEY`)
- *(Optional)* **Google Cloud OAuth** credentials for Google Calendar integration
- *(Optional)* **Docker** to run Redis for BullMQ background workers (the backend automatically falls back to inline execution if Redis is offline)

### 1. Database Setup (Supabase)
1. Open your Supabase project's **SQL Editor**.
2. Run the schema and storage scripts in [`supabase/`](supabase/):
   - Base tables & RLS policies ([`supabase/schema.sql`](supabase/schema.sql), [`supabase/migrations/create_all_missing_tables.sql`](supabase/migrations/create_all_missing_tables.sql), [`supabase/migrations/fix_schema_and_add_features.sql`](supabase/migrations/fix_schema_and_add_features.sql))
   - Storage buckets & policies ([`supabase/storage.sql`](supabase/storage.sql))

### 2. Backend Setup
```bash
cd backend
npm install
```

Create `backend/.env`:
```env
PORT=3001
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
FRONTEND_URL=http://localhost:5173

SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.0-flash

# Optional: Google Calendar OAuth
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3001/api/calendar/auth/google/callback

# Optional: Redis & Email
REDIS_URL=redis://localhost:6379
RESEND_API_KEY=
EMAIL_FROM=Smart Meeting Assistant <noreply@yourdomain.com>
```

Start the backend:
```bash
npm run dev
```

### 3. Frontend Setup
```bash
cd frontend
npm install
```

Create `frontend/.env`:
```env
VITE_API_URL=http://localhost:3001
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Start the frontend dev server:
```bash
npm run dev
```

### 4. *(Optional)* Run Redis for Background Job Queues
```bash
docker-compose up -d
```

---

## Available Scripts

### Backend (`/backend`)
- `npm run dev` — Start development server with `nodemon`
- `npm run build` — Compile TypeScript to `dist/`
- `npm start` — Run compiled production server
- `npm run worker` — Start standalone BullMQ worker process

### Frontend (`/frontend`)
- `npm run dev` — Start Vite development server
- `npm run build` — Run `tsc -b` and Vite production build
- `npm run lint` — Run ESLint
- `npm run preview` — Preview production build

---

## License

ISC
