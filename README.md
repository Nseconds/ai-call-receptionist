# AI Call Receptionist: a voice agent that books appointments by phone (Vapi + n8n + Google Calendar)

[![CI](https://github.com/Nseconds/ai-call-receptionist/actions/workflows/ci.yml/badge.svg)](https://github.com/Nseconds/ai-call-receptionist/actions/workflows/ci.yml)

A caller phones a dental clinic and talks to **Anu**, an AI receptionist. She checks the real calendar, offers free
times, books, cancels or reschedules the appointment during the call, and takes messages. After the call,
n8n logs it, sends a confirmation, reminds the patient the evening before and, every night, has an LLM score
each call and sends the clinic a report. Example business: *Smile Care Dental Clinic, Kozhikode* (fictional).

## How a call flows

```mermaid
sequenceDiagram
    participant C as Caller
    participant V as Vapi voice agent (speech-to-text, LLM, voice)
    participant N as n8n webhooks
    participant G as Google Calendar
    participant S as Google Sheets
    C->>V: "Can I get a cleaning tomorrow evening?"
    V->>N: check_availability(date, service)
    N->>G: events that day
    N-->>V: "Free: 2:00 PM, 2:30 PM, 4:00 PM …"
    V->>C: offers times, asks name + mobile
    V->>N: book_appointment(name, phone, date, time)
    N->>G: re-check slot, create event
    N->>S: log booking
    N-->>V: "Booked cleaning … at 4:00 PM"
    V->>C: confirms
    V->>N: end-of-call report
    N->>S: log call (summary, transcript)
```

## Workflows (`workflows/`, import in n8n)

| # | Workflow | Trigger | What it does |
|---|---|---|---|
| 1 | check_availability | Vapi tool webhook | Free slots for a date and service: opening hours, lunch break, 2-hour notice, busy events |
| 2 | book_appointment | Vapi tool webhook | Re-checks the slot (no double booking), creates the Calendar event, logs to Sheets, SMS confirmation (Twilio, optional) |
| 3 | cancel / reschedule | Vapi tool webhook | Finds the caller's next booking by phone number; cancels it or guides the reschedule |
| 4 | take_message | Vapi tool webhook | Saves a call-back message |
| 5 | call log | Vapi end-of-call report | Duration, outcome, summary and transcript to the Calls sheet |
| 6 | nightly report | 21:00 IST | Gemini scores every call (booking correct, polite, on topic, 1-5) and sends a Telegram report |
| 7 | reminders | 18:00 IST | SMS reminder for each of tomorrow's appointments (Twilio, optional) |

All logic lives in `src/*.js` and is **unit-tested** (`tests/`, 9 tests, IST time handling included). The workflows are
**generated** from that code (`scripts/build-workflows.mjs`), and CI checks every node and parameter against
n8n's real node definitions (`scripts/validate.cjs`).

## Run it

1. **n8n** (free self-hosted): install Docker Desktop, then `powershell -ExecutionPolicy Bypass -File scripts\start-n8n.ps1`.
2. In n8n: *Workflows → Import from file* for each file in `workflows/`; connect Google Calendar, Google Sheets (tabs `Bookings`, `Messages`, `Calls`), Telegram and Gemini credentials; activate.
3. **Test without a phone**: `N8N_URL=http://localhost:5678 node scripts/simulate-call.mjs` plays a whole call (availability → book → double-booking refused → cancel → message).
4. **Vapi**: create an assistant from `vapi/assistant.json` + `vapi/system-prompt.md`, replace `YOUR-N8N` with your n8n URL, and talk to it with Vapi's web call. Add a phone number later.

## Tech

Vapi (voice agent: Deepgram speech-to-text, LLM with tool calling, text-to-speech) · n8n · Google Calendar API ·
Google Sheets · Gemini (call scoring) · Twilio SMS (optional) · Telegram · Node.js tests · GitHub Actions.

## License

MIT. See [LICENSE](LICENSE).
