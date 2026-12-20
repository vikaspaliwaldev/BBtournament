# 7 PD Carnival 2026 — Basketball Shooting Challenge

An offline-ready tournament organizer, Swiss & Round-Robin standings tracker, fixture manager, live running-clock timer, and real-time referee scoresheet built for the **7 Plumeria Drive (7PD) Sports Committee — Basketball Shooting Challenge** (Men's, Women's, and Kid's events).

---

## Screenshots

### Tournament Overview Dashboard
Live event switcher, KPI summary cards (teams/players, match progress, highest score, clock regulation), compact standings table, and recent match results.

![Tournament Overview Dashboard](docs/screenshots/overview.png)

### Color-Coded Score Entry & Official Scoresheet
Real-time 5-player × 10-shot matrix with color-coded point zones and thick vertical dividers so scorers can distinguish shot values at a glance and avoid tapping the wrong point column:

- **Blue — Free Throws (1 Pt):** `FT 1`, `FT 2`
- **Green — 1-Pointers: Green Key (1 Pt):** `1P #1` – `1P #3`
- **Orange/Amber — 2-Pointers: Mid-Range (2 Pts):** `2P #1` – `2P #3` *(5 shots in Kid's event)*
- **Purple — 3-Pointers: Arc (3 Pts):** `3P #1`, `3P #2` *(Men's & Women's only)*

Light tinted cells indicate **`0` (Miss)** and solid dark zone fills indicate **`1` (Made)** across desktop/tablet grid, landscape full-screen mode, mobile shooter pad, and the official printable/spectator sheet.

![Color-Coded Official Scoresheet & Score Entry](docs/screenshots/score-entry.png)

### Match Fixtures & Live Court Center
Filter matches by status (**All / Live / Upcoming / Completed**), round, or stage; search by team, match number, or court; expand the match-day parallel timetable; share results; and export schedule PDFs/CSVs. Includes walkover/bye badges and admin overrides.

![Match Fixtures & Live Court Center](docs/screenshots/fixtures.png)

### Standings, Tie-Breakers & MVP Leaderboard
Automatic Swiss and Round-Robin standings sorted strictly by **Match Winning Points (PTS) → Point Difference (Diff) → Accuracy %**, with Buchholz (BH) and tie-break wins (TB W) columns, plus MVP candidates, Awards & MVP, and Tournament Statistics tabs.

![Standings & MVP Leaderboard](docs/screenshots/standings.png)

### Teams & Players Rosters
Manage participating wings/teams, round-robin groups, player rosters, jersey numbers, captain badges, team disqualification status, and per-player scoring consistency sparklines across matches.

![Teams & Players Rosters](docs/screenshots/teams.png)

### Rules Handbook & Interactive Half-Court Scoring Zones
Plain-English beginner's guide to the Swiss format, points ladder, and MVP awards alongside an interactive half-court diagram showing shot quotas, feeder station boundaries, and official rule PDFs.

![Rules & Guide](docs/screenshots/rules.png)

![Interactive Half-Court Scoring Zones](docs/screenshots/court-zones.png)

---

## Key Features & Functionalities

### 1. Tournament Management (Multi-Event)
- Supports multiple simultaneous events (e.g., **Men's**, **Women's**, and **Kid's** editions) with an instant event switcher.
- Configurable **Swiss System** or **Round-Robin** formats, number of rounds, parallel courts (e.g., Ring A & Ring B), half duration, win/loss points, daily start time, slot duration, round break minutes, and forbidden pairs.
- Automatic **Swiss round generation** pairing teams by standings without rematches, handling odd team counts with automatic Byes.
- One-click **Official Carnival 2026** starter data seeding (admins only).

### 2. Live Score Entry & Running-Clock Scoresheet
- **Workflow steps:** Coin Toss & Shooting Order → Shooter/Feeder Pairing → 1st Half → 2nd Half → Final Result & Sign-Off.
- **Color-coded scoring views** across desktop/tablet live grid, full-screen landscape overlay, mobile portrait active-shooter pad, and the official printable table.
- **Real-time running clock** (default `05:00` per half) with audio cues, haptic feedback, screen wake-lock support, and a post-finish auto-lock grace window with manual admin edit lock/unlock.
- **Keyboard shortcuts:** `Space` (start/pause clock), `1`/`0` (made/miss), arrow keys (navigate grid), `Z` (undo last tap).
- **Pairing rules auditor:** Automatically flags self-feeding, duplicate shooters in the same half, feeders assigned to 2+ players in one match, or repeat teammate pairings across the tournament.
- **Sudden-death tie-breaker** tracking (1 extra shot per player for each team).
- **Walkover override:** Admins can award a Bye/Walkover or clear a prior walkover and determine the winner strictly by actual entered points.
- **Multi-court workspace dock:** Keep multiple live match sheets open in tabs or side-by-side split view.

### 3. Broadcast & Courtside Display
- **Big-Screen / Projector Scoreboard:** High-contrast live courtside display showing team totals, clock status, active shooters, and final winner banner.
- **YouTube / PRISM Live Stream Overlay:** Transparent browser-source overlay URLs (court mode or match mode, landscape/portrait, bar/compact styles) with live connection heartbeat monitoring (**Stream Health**).

### 4. Standings, Bracket & Statistics
- **Standings ranking order:**
  1. Match Winning Points (`PTS`)
  2. Point Difference (`Diff` = Points For − Points Against)
  3. Shooting Accuracy `%`
- Additional metrics tracked: Played (`P`), Wins (`W`), Losses (`L`), Buchholz (`BH`), Tie-Break Wins (`TB W`), Points For (`PF`), Points Against (`PA`), and total Shots Made/Attempted.
- **Awards & MVP Awards:** Golden Arm (top scorer), 3-Point Leader (2-Point Leader in Kid's), Sharpshooter (best accuracy %, min. 5 attempts), and Best Team Half.
- **Tournament Statistics view** powered by Recharts visualizations.

### 5. Team & Player Administration
- Create, edit, and delete groups, teams, and players with jersey numbers and captain flags.
- **Team Disqualification:** Admins can disqualify a team (with optional reason and timestamp) for misconduct or no-shows; disqualified teams are clearly indicated in Standings/Fixtures and excluded from subsequent Swiss pairings and bracket progression. Supports double-disqualification matches when both teams fail to report.
- **Player consistency sparklines** and match participation counts to help rotate extra squad players evenly.

### 6. Exports, Reports & Sharing
- **PDF Exports (`jsPDF` + `jspdf-autotable`):** Match-day parallel timetable, fixtures PDF, standings report, full match report PDF, and a 3-page Swiss Format & Points Handbook PDF.
- **CSV Exports:** Single-match shot breakdown CSV, fixtures CSV, and standings CSV.
- **JSON Backup:** Full tournament data backup export.
- **WhatsApp-ready Match Summary:** One-click copy of formatted final score, top shooters, and standings summary.
- **Print-ready sheets** with dedicated print chrome styling.

### 7. Security, Auth & Real-Time Sync
- **Public read access** for spectators to view live scores, fixtures, standings, rosters, and rules without logging in.
- **Role-based Admin access:** Primary organizer authenticated via Firebase Auth (Google email) plus optional **passcode-verified Co-Admin access** for referees so primary credentials are never shared.
- **Firestore Security Rules (`firestore.rules`):** Default-deny safety net, strict field validation, immutable audit metadata, timestamp checks, and schema bounds across all collections.
- **GCP Cloud Cost Estimator** modal (admin only) for tracking projected Cloud Run & Firestore usage.

### 8. Progressive Web App (PWA) & Notifications
- Installable as a standalone mobile/desktop app (**7PD Hoops**) via `vite-plugin-pwa` with Workbox runtime caching and an **Offline Sync Banner** for queued updates.
- Opt-in browser notifications and in-app toast alerts for live match status changes.

---

## Scoring & Format Summary

| Shot Zone | Color Band | Men's & Women's | Kid's Event | Points per Basket |
| :--- | :--- | :--- | :--- | :--- |
| Free Throws | Blue | 2 shots | 2 shots | **1 pt** |
| Green Key (`1P`) | Green | 3 shots | 3 shots | **1 pt** |
| Mid-Range (`2P`) | Orange/Amber | 3 shots | 5 shots | **2 pts** |
| 3-Point Arc (`3P`) | Purple | 2 shots | *Not used* | **3 pts** |
| **Max / Player** | — | **17 pts** (10 shots) | **15 pts** (10 shots) | — |
| **Max / Team Half** | — | **85 pts** (50 shots) | **75 pts** (50 shots) | — |

- **Match Points:** Win / Bye / Walkover = **2 pts** · Loss = **0 pts**.
- **Clock:** `5:00` running clock per half (10 minutes regulation total per match).
- **Unique Positions:** No two shots from the same physical spot, except the two Free Throws.
- **Fixed Out-of-Bounds Feeder:** Feeder passes from under the backboard; shooter retrieves their own rebound and passes back out before the next shot.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion, Recharts
- **Backend / Dev Server:** Express (`server.ts`) with Vite middleware in dev, SSE live sync, overlay heartbeat relay, and chunked MP4 range streaming
- **Database & Auth:** Firebase Firestore & Firebase Authentication (with client config in `firebase-applet-config.json` and schema/rules in `firebase-blueprint.json` / `firestore.rules`)
- **Exports:** `jspdf`, `jspdf-autotable`, custom CSV & JSON backup utilities
- **PWA:** `vite-plugin-pwa` with Workbox caching

---

## Project Structure

```text
.
├── docs/screenshots/          # Real application screenshots used in README
├── public/                    # PWA icons, manifest assets, static media
├── server/                    # Server-side SQLite helper module
├── src/
│   ├── components/
│   │   ├── OverviewPage.tsx
│   │   ├── FixturesPage.tsx
│   │   ├── LiveScoresheetPage.tsx
│   │   ├── StandingsPage.tsx
│   │   ├── TournamentStatisticsView.tsx
│   │   ├── TeamsPlayersPage.tsx
│   │   ├── RulesGuidePage.tsx
│   │   ├── CourtZoneDiagram.tsx
│   │   ├── BigScreenScoreboard.tsx
│   │   ├── BroadcastOverlayView.tsx
│   │   ├── BroadcastStudioModal.tsx
│   │   ├── MultiCourtWorkspaceBar.tsx
│   │   ├── AdminAuthModal.tsx
│   │   ├── TournamentModal.tsx
│   │   └── ...
│   ├── lib/
│   │   ├── apiService.ts      # Firestore CRUD & real-time subscriptions
│   │   ├── firebase.ts        # Firebase app/auth/firestore initialization
│   │   ├── scoring.ts         # Totals, standings, tie-breakers & pairing auditor
│   │   ├── pdfExport.ts       # Schedule, match & handbook PDF generators
│   │   ├── csvExport.ts       # Match, fixtures & standings CSV generators
│   │   ├── backupExport.ts    # Full JSON tournament backup
│   │   ├── broadcastOverlay.ts
│   │   ├── notifications.ts
│   │   ├── adminGuard.ts
│   │   ├── gcpCostEstimator.ts
│   │   └── carnival2026Data.ts
│   ├── types/tournament.ts    # Core TypeScript models & shot column metadata
│   └── App.tsx
├── firebase-blueprint.json    # Firestore data model blueprint
├── firestore.rules            # Firestore security rules
├── server.ts                  # Express entry point (dev & production)
├── vite.config.ts             # Vite + Tailwind + PWA configuration
└── package.json
```

---

## Firestore Collections

| Collection | Purpose |
| :--- | :--- |
| `/tournaments/{tournamentId}` | Event configuration, format, Swiss settings, forbidden pairs & status |
| `/groups/{groupId}` | Optional round-robin groups within a tournament |
| `/teams/{teamId}` | Teams, short codes, colors, captains & disqualification metadata |
| `/players/{playerId}` | Team player rosters, jersey numbers & captain flags |
| `/matches/{matchId}` | Fixtures, live timer state, 5×10 scoresheet rows, tie-breaks, walkover/bye/DQ flags & sign-off |
| `/admins/{adminUid}` | Authorized admin/co-admin UIDs |
| `/adminConfig/{configId}` | Primary-admin-managed SHA-256 passcode configuration |
| `/overlayHeartbeats/{channelId}` | Active broadcast overlay heartbeats for Stream Health monitoring |

---

## Getting Started

### Prerequisites
- Node.js 20+ (or compatible runtime) and `npm`

### Environment Variables
Copy `.env.example` to `.env` and configure values as needed:

```env
GEMINI_API_KEY="MY_GEMINI_API_KEY"
APP_URL="MY_APP_URL"
ADMIN_PASSCODE="" # Optional; if empty, first organizer sets it via the in-app setup form
```

### Scripts

```bash
# Install dependencies
npm install

# Run development server (Express + Vite on port 3000)
npm run dev

# Type-check with TypeScript
npm run lint

# Build production bundle
npm run build

# Start production server
npm start
```
