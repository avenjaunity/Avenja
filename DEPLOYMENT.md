# AVENJAUNITY — Production Deployment Guide

This guide covers deploying **AVENJAUNITY** to **MongoDB Atlas**, **Render** (Backend Node.js/Express API), and **Vercel** (Frontend).

## 1. Environment Variables

Configure these secrets in your hosting platform (never commit `.env` files):

- `MONGODB_URI` — Your MongoDB Atlas connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/avenjaunity?retryWrites=true&w=majority`).
- `SESSION_SECRET` — A random 64-character hex string used to sign HMAC-SHA256 bearer session tokens.
- `ADMIN_EMAIL` — Initial Super Admin email address.
- `ADMIN_PASSWORD` — Initial Super Admin password (min. 10 characters). If omitted during local preview, the **first-run setup form** inside `/admin` allows claiming the Super Admin account once and then locks permanently.
- `BEP20_WALLET_ADDRESS` — Initial USDT (BEP20) receiving treasury address (can be edited anytime in the Super Admin Panel).

## 2. MongoDB Atlas Setup

1. Create a free or dedicated M10+ cluster on [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Create a database user with `readWrite` privileges on database `avenjaunity`.
3. Add your Render egress IP addresses (or `0.0.0.0/0` temporarily during initial verification) to Network Access.
4. Create all 19 unique-indexed collections listed in `server/mongoModels.ts`:
   - `Users`, `UserIDs`, `Packages`, `Referrals`, `Genealogy`, `Payments`, `ROILedger`, `CommissionLedger`, `DirectIncome`, `LevelIncome`, `LevelQualifications`, `RankAchievements`, `Tokens`, `Wallets`, `WalletTransactions`, `Notifications`, `Admins`, `Settings`, `AuditLogs`.
5. Note: When `MONGODB_URI` is not supplied (e.g., inside local preview containers), the backend automatically persists all state atomically to `.data/avenjaunity.json` with an async transaction mutex so every feature works end-to-end with zero external setup.

## 3. Backend Deployment (Render)

1. Connect your GitHub repository as a **Web Service** on Render.
2. Runtime: **Node 20+**.
3. Build command: `npm install && npm run build`
4. Start command: `npm start`
5. Set environment variables (`PORT=3000`, `NODE_ENV=production`, `MONGODB_URI`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `BEP20_WALLET_ADDRESS`).
6. Verify health check endpoint: `GET /api/health`.

## 4. Frontend Deployment (Vercel / Unified Full-Stack)

- For a unified single-origin deployment on Render/Cloud Run, `server.js` serves both `/api/*` and the compiled `dist/` frontend seamlessly.
- For split Vercel frontend + Render backend deployment:
  1. Deploy the repository on Vercel with Framework Preset **Vite**.
  2. Build Command: `npx vite build`
  3. Output Directory: `dist`
  4. Configure `vercel.json` rewrite rules to proxy `/api/(.*)` to `https://<your-render-service>.onrender.com/api/$1`.
