const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app = express();

// ─── Middleware ───

app.use(cors({
  origin: process.env.FRONTEND_URL || 'https://retrai-pro.puter.site',
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '1mb' }));

// ─── Rate limiting ───

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: 100,                    // 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests — try again in 15 minutes' },
});
app.use(limiter);

// ─── Auth middleware ───

const { validateToken } = require('./utils/auth');
app.use('/api', (req, res, next) => {
  // Health check doesn't need auth
  if (req.path === '/health') return next();

  const authHeader = req.headers.authorization;
  const error = validateToken(authHeader);
  if (error) {
    return res.status(401).json({ error });
  }
  next();
});

// ─── Routes ───

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/search', require('./routes/search'));
app.use('/api/embeddings', require('./routes/embeddings'));
app.use('/api/batch', require('./routes/batch'));

// ─── 404 handler ───

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// ─── Error handler ───

app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err?.message || String(err));
  res.status(500).json({ error: 'Internal server error' });
});

// ─── Start ───

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Retrai Pro backend running on port ${PORT}`);
  console.log(`Frontend origin: ${process.env.FRONTEND_URL || 'https://retrai-pro.puter.site'}`);
});
