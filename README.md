# Finance Tracker

A full-stack personal finance management app with AI-powered transaction detection. Built with the MERN stack and Groq LLM natural-language transaction parsing.

🔗 **Live Demo:** [my-financetracker-app-2026.vercel.app](https://my-financetracker-app-2026.vercel.app)
📦 **Repo:** [github.com/awanishmani26/Finance-Tracker](https://github.com/awanishmani26/Finance-Tracker)

---

## Features

- **JWT Authentication** — register, login, session persistence via `sessionStorage`
- **AI Transaction Input (Groq LLM)** — type natural language like `"five hundred spent on grocery"` or `"got cashback on swiggy 120"`, and the backend LLM service auto-detects `type`, `category`, numeric `amount` (including word numbers), relative `date`, and `icon`
- **Amount Validation** — rejects entries without a valid amount and prompts the user to provide one
- **Income & Expense Management** — add, view, delete transactions, and export to `.xlsx`
- **Dashboard Analytics** — balance summary, bar chart (last 30 days expenses), pie chart (last 60 days income), recent transactions
- **Profile Photo Upload** — stored on Cloudinary, persists across sessions
- **Responsive UI** — sidebar navigation, chart components built with Recharts

---

## Tech Stack

**Frontend**
- React 18, React Router v6, Recharts
- Axios, Context API for global state
- Vite (bundler), deployed on Vercel

**Backend & AI Parsing**
- Node.js, Express.js
- MongoDB Atlas + Mongoose
- Groq Chat Completions API (`openai/gpt-oss-20b` in JSON mode via `backend/services/llmService.js`)
- JWT (`jsonwebtoken`), `bcryptjs`, Multer + Cloudinary
- Deployed on Render

---

## Project Structure

```text
Finance-Tracker/
├── backend/
│   ├── config/          # DB + Cloudinary config
│   ├── controllers/     # Auth, Income, Expense, Dashboard, AI
│   ├── middleware/      # JWT auth, Multer upload
│   ├── models/          # User, Income, Expense schemas
│   ├── routes/          # Express route definitions
│   ├── services/        # Groq LLM transaction parser (llmService.js)
│   ├── .env.example     # Required backend environment variables
│   └── server.js
│
└── frontend/
    └── src/
        ├── components/  # Sidebar, Charts, TransactionItem, AddTransactionModal, etc.
        ├── context/     # UserContext (global auth state)
        ├── pages/       # Dashboard, Income, Expense, Auth
        ├── utils/       # axiosInstance, apiPaths, helpers
        └── App.jsx
```

---

## AI Transaction Parsing — How It Works

Natural-language transaction notes sent to `POST /api/v1/ai/process` go through `backend/services/llmService.js`:

1. **LLM Classification & Extraction** — Groq (`openai/gpt-oss-20b`, `response_format: { type: "json_object" }`, `temperature: 0`) classifies context into `income` or `expense`, assigns a category, parses numeric or written-out amounts, and resolves relative dates (e.g., `"yesterday"`).
2. **Validation** — ensures `type` is `"income"` or `"expense"`, `category` is non-empty, and `amount` is a positive number (returning HTTP `400` if no amount was mentioned).
3. **Icon Mapping** — maps `category` to an emoji via `ICON_MAP` (fallback `"💸"`).
4. **Persistence** — saves the record into MongoDB `Income` or `Expense` and returns `{ success, transaction, parsed }`.

---

## Local Setup

1. **Backend (`backend/`)**
   ```bash
   cd backend
   npm install
   ```
   Create `backend/.env` (see `backend/.env.example`):
   - `PORT=5000`
   - `MONGO_URI` — MongoDB Atlas connection string
   - `JWT_SECRET` — random secret key
   - `CLIENT_URL=http://localhost:5173`
   - `GROQ_API_KEY` — your Groq API key
   - `GROQ_MODEL=openai/gpt-oss-20b` *(optional, defaults to `openai/gpt-oss-20b`)*
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

   Start backend: `npm run dev`

2. **Frontend (`frontend/`)**
   ```bash
   cd frontend
   npm install
   ```
   Create `frontend/.env`:
   - `VITE_BASE_URL=http://localhost:5000`

   Start frontend: `npm run dev`

---

## Deployment

| Service | Platform | Root Directory | Key Environment Variables |
|---------|----------|----------------|---------------------------|
| Frontend | Vercel | `frontend` | `VITE_BASE_URL` |
| Backend | Render | `backend` | `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, `GROQ_API_KEY`, `GROQ_MODEL`, `CLOUDINARY_*` |
| Database | MongoDB Atlas | — | Whitelist access configured (`0.0.0.0/0` for Render) |
| Media Storage | Cloudinary | — | — |