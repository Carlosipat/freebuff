# ─── Dockerfile: Retrai Frontend ───
#
# Multi-stage build:
#   1. Build stage  — install deps & compile Vite production bundle
#   2. Serve stage  — Nginx Alpine serving the static build
#
# Usage:
#   docker build -t retrai-frontend .
#   docker run -p 8080:80 retrai-frontend

# ─── Stage 1: Build ─────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency manifests first (layer caching)
# Uses npm install instead of npm ci for broader lockfile compatibility
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

# Copy source code
COPY . .

# Build the production bundle
RUN npm run build

# ─── Stage 2: Serve ──────────────────────────────────────────────
FROM nginx:1.27-alpine

# Copy our custom nginx config (SPA routing, gzip, caching)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy built assets from the builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Expose port 80
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://localhost/ || exit 1

# Run Nginx in foreground
CMD ["nginx", "-g", "daemon off;"]
