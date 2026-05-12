# 🌿 Hope Pathways

**Suicide Prevention Network Hackathon — Prototype**

A calm, anonymous mental health navigation tool that helps someone who feels overwhelmed take the next safe step toward support.

---

## Why static HTML / CSS / JS?

Corporate proxy restrictions blocked `npm install`, Vite, and all CDN-based dependency installation during the hackathon. We pivoted to a **zero-dependency static prototype** that runs by opening a single HTML file in any browser — no build step, no server, no packages.

---

## Problem statement

People in crisis or emotional distress often face too many choices and not enough clarity. Hope Pathways provides a guided, 3-minute check-in that gently asks a few plain-language questions and matches the person with a clear next step — whether that is urgent support, a local service, peer connection, or self-guided resources.

---

## MVP scope (3 pages)

| Page | File | Purpose |
|------|------|---------|
| Landing | `index.html` | Calm entry point with urgent help links |
| Guided check-in | `chat.html` | 4-step chat-style triage demo |
| Result | `result.html` | Matched pathway recommendation |

---

## How to run

1. Download or clone this folder.
2. Open **`index.html`** in any modern browser (Chrome, Edge, Firefox, Safari).
3. That's it — no install, no server, no build.

---

## File structure

```
HopePathways/
  index.html      Landing page
  chat.html       Guided check-in demo
  result.html     Matched pathway result
  styles.css      All styles (CSS variables, mobile-first)
  script.js       Vanilla JS logic (localStorage, chat flow)
  README.md       This file
```

---

## Safety disclaimer

> **Hope Pathways does not replace professional crisis support, emergency services, therapy, or medical care.**
>
> This is a hackathon prototype only. It is not a medical, clinical, diagnostic, or therapy tool. It must not be used as a substitute for professional help.
>
> If you or someone else is in immediate danger, call **000** (Australia) or your local emergency number.

---

## Future enhancements

- **React + TypeScript** — Convert to a component-based architecture with type safety.
- **AI-guided triage** — Use LLMs to provide empathetic, personalised navigation.
- **SMS / WhatsApp entry** — Let users start the check-in via text message.
- **Local support directory** — Real-time service availability and distance-based results.
- **Staff dashboard** — Alert duty managers when a crisis pathway is triggered.
- **Human escalation** — Warm handoff to a trained support worker mid-conversation.
- **Follow-up check-ins** — Scheduled, opt-in follow-ups via preferred channel.

---

## Team

Built at the Suicide Prevention Network Hackathon.