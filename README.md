# FocusLock

[![tests](https://github.com/tejashendre/focuslock/actions/workflows/tests.yml/badge.svg)](https://github.com/tejashendre/focuslock/actions/workflows/tests.yml)

> **A Chrome extension that keeps you on one tab for 25 minutes at a time. Not a timer. Not a reminder. A lock.**

FocusLock puts the browser into enforced fullscreen on a single tab for a focus interval. Switch tab, open a new one or leave fullscreen, and it puts you back. No dependencies and no network calls.

https://github.com/user-attachments/assets/8529740e-5e28-417f-8079-7621848b961e

<sub>24 seconds, with sound. Spatial motion product demo showing enforced single-tab fullscreen focus, timer countdown HUD, and lock states (IDLE, FOCUS, HOLD). If the player does not load, the same file is in [media/focuslock-demo.mp4](media/focuslock-demo.mp4). Audio: original local score with synthesized tactile accents.</sub>

<details>
<summary><b>On a phone?</b> Watch the vertical cut (24 seconds)</summary>

https://github.com/user-attachments/assets/63f423b1-f21d-4dee-be68-b79ba36eb76d

<sub>Same film recomposed for 9:16. File: [media/focuslock-demo-9x16.mp4](media/focuslock-demo-9x16.mp4).</sub>

</details>

**Demo video:** above | **Repository:** you are here | **Author:** [Tejas Hendre](https://www.tejashendre.com/)

---

## 1. The Business Problem (Why I built this)

I lose hours to context-switching. Not to distraction in the ordinary sense, but to the specific pattern where a task gets hard for two seconds and a new tab appears without a conscious decision having been made.

Every tool I tried treated this as a motivation problem. Pomodoro timers count down politely while you ignore them. Blocklists get disabled in four clicks. Habit trackers reward you for the streak and say nothing about the moment the tab opens.

**The moment the tab opens is the whole problem.** A tool that only notices afterwards has already lost. Remove the option rather than resist it.

---

## 2. System Architecture & Flow

The design decision that matters: **the loop continues by default.** Most Pomodoro tools stop after one interval and require you to restart, which reintroduces the decision point the tool exists to remove.

```mermaid
stateDiagram-v2
    [*] --> IDLE
    
    IDLE --> FOCUS : Start Session
    FOCUS --> BREAK : 25 min timer ends
    BREAK --> FOCUS : 5 min timer ends (Auto-loops)
    FOCUS --> HOLD : User needs a pause
    HOLD --> FOCUS : Resume
    
    FOCUS --> IDLE : Mark Task Done
    BREAK --> IDLE : Mark Task Done
    HOLD --> IDLE : Cancel Session
```

### Technical Workflow
```mermaid
graph LR
    A[Side Panel UI] -->|Commands| B(Background Service Worker)
    B -->|Persists State| C[(chrome.storage.local)]
    B -->|Enforces State| D[Chrome Window API]
    D -->|Locks to| E{Fullscreen Single Tab}
    
    B -->|Injects| F[Content Script]
    F -->|Renders| G[Shadow DOM Overlay HUD]
    
    style B fill:#f9f,stroke:#333,stroke-width:2px
    style G fill:#bbf,stroke:#333,stroke-width:2px
```

---

## 3. Core Principles & Execution (How I do my work)

This extension is built around enforcing constraints and robust state management:

- **State Persistence Over Suspension:** Built on Manifest V3, the service worker can be suspended by Chrome at any time. State is never kept in memory globals; it strictly reads and writes to chrome.storage.local.
- **Absolute Isolation:** The in-page timer sits in a closed Shadow DOM, so the page's styles do not change it and its scripts cannot read inside it.
- **Fail-Safe Restoration:** Handling edge cases where window IDs change, browsers crash, or users try to manually exit fullscreen (the extension puts it back).
- **Zero Distraction Footprint:** No network calls, no tracking, no bloat. 100% offline.

---

## 4. Tech Stack

- **Core:** Manifest V3, Vanilla JavaScript, HTML5, CSS
- **APIs:** chrome.windows, chrome.storage.local, chrome.alarms, chrome.sidePanel, chrome.scripting

---

## 5. What it does not do

- It locks Chrome, not the computer. You can still switch to another program.
- **Hold**, **Done** and **Cancel** end the lock at any time, and so does closing the window. It removes the easy slip, not your free choice.
- Chrome's own pages, such as settings and the web store, cannot be locked, because extensions may not draw on them. FocusLock refuses to start there.
- After a browser restart the lock is released and the session is logged as abandoned.

---

## 6. Tests

```bash
node --test tests/*.test.mjs
```

8 tests run the real `background.js` against a small stand-in for Chrome: starting and refusing a lock, undoing a tab switch, the 25/5 loop, going on hold at an empty desk, resuming with the time that was left, closing the tab or window, and a browser restart. They need Node 22 and nothing else. The look of the panel and the timer is checked by hand.

---

## 7. Usage / Installation

1. Clone or download this repository.
2. Open Chrome and go to `chrome://extensions/`.
3. Enable **Developer mode** in the top right.
4. Click **Load unpacked** and select the folder containing this code.
5. Pin the extension and click the icon to open the Side Panel to start your focus session.
