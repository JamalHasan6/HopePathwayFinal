# 🌿 Hope Pathways

**Suicide Prevention Network Hackathon — Prototype**

A calm, anonymous mental health navigation tool that helps someone who feels overwhelmed take the next safe step toward support.

---

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18 · TypeScript · Vite · React Router |
| Backend | Node.js · Express · TypeScript |
| Data | In-memory (localStorage + server-side Map) |

---

## Problem statement

People in crisis or emotional distress often face too many choices and not enough clarity. Hope Pathways provides a guided, 3-minute check-in that gently asks a few plain-language questions and matches the person with a clear next step — whether that is urgent support, a local service, peer connection, or self-guided resources.

---

## MVP scope (3 pages)

| Page | Route | Purpose |
|------|-------|---------|
| Landing | `/` | Calm entry point with urgent help links |
| Guided check-in | `/chat` | 4-step chat-style triage |
| Result | `/result` | Matched pathway recommendation |

---

## How to run

### Prerequisites

- **Node.js** ≥ 18
- **npm** ≥ 9

### 1. Install dependencies

```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### 2. Start the backend

```bash
cd backend
npm run dev
```

The API server starts at **http://localhost:3001**.

### 3. Start the frontend

```bash
cd frontend
npm run dev
```

The app opens at **http://localhost:5173**. The Vite dev server proxies `/api` requests to the backend automatically.

### 4. Build for production

```bash
# Backend
cd backend
npm run build        # outputs to backend/dist/

# Frontend
cd ../frontend
npm run build        # outputs to frontend/dist/
```

---

## Project structure

```
HopePathways/
├── frontend/                   React + TypeScript + Vite
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Landing.tsx
│   │   │   ├── Chat.tsx
│   │   │   └── Result.tsx
│   │   ├── components/
│   │   │   ├── Header.tsx
│   │   │   ├── ChatBubble.tsx
│   │   │   ├── ProgressBar.tsx
│   │   │   ├── ResultCard.tsx
│   │   │   └── UrgentSupport.tsx
│   │   ├── styles/global.css
│   │   ├── types/index.ts
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── package.json
│   ├── vite.config.ts
│   └── tsconfig.json
├── backend/                    Node.js + Express + TypeScript
│   ├── src/
│   │   ├── index.ts
│   │   ├── routes/session.ts
│   │   └── types/index.ts
│   ├── package.json
│   └── tsconfig.json
└── README.md
```

---

## API endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/session` | Create anonymous check-in session |
| POST | `/api/session/:id/answer` | Submit a step answer |
| POST | `/api/session/:id/complete` | Finalize session & get triage result |
| GET | `/api/session/:id` | Retrieve session data |
| GET | `/api/health` | Health check |

---

## Safety disclaimer

> **Hope Pathways does not replace professional crisis support, emergency services, therapy, or medical care.**
>
> This is a hackathon prototype only. It is not a medical, clinical, diagnostic, or therapy tool. It must not be used as a substitute for professional help.
>
> If you or someone else is in immediate danger, call **000** (Australia) or your local emergency number.

---

## Future enhancements

- **AI-guided triage** — Use LLMs to provide empathetic, personalised navigation.
- **SMS / WhatsApp entry** — Let users start the check-in via text message.
- **Local support directory** — Real-time service availability and distance-based results.
- **Staff dashboard** — Alert duty managers when a crisis pathway is triggered.
- **Human escalation** — Warm handoff to a trained support worker mid-conversation.
- **Follow-up check-ins** — Scheduled, opt-in follow-ups via preferred channel.
- **Database** — Persist anonymous sessions (PostgreSQL / MongoDB).
- **Deployment** — Docker container with CI/CD pipeline.

---

## Team

Built at the Suicide Prevention Network Hackathon.