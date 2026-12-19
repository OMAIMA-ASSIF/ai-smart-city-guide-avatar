# Build Stage : export web statique Expo.
FROM node:20-alpine AS builder

WORKDIR /app

ENV CI=1 \
    EXPO_NO_TELEMETRY=1

# URL du backend integree au bundle Expo web.
ARG EXPO_PUBLIC_API_BASE_URL=http://localhost:3001
ENV EXPO_PUBLIC_API_BASE_URL=${EXPO_PUBLIC_API_BASE_URL}

# Installer les dependances (package-lock + .npmrc legacy-peer-deps).
COPY package.json package-lock.json .npmrc ./
RUN npm ci

# Copier le code source puis produire le site statique dans dist/.
COPY . .
RUN npx expo export --platform web --output-dir dist

# Serve Stage : nginx avec repli SPA.
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
