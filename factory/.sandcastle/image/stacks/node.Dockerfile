FROM node:22-bookworm

RUN npm install -g pnpm@10.7.0

ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
ARG PLAYWRIGHT_VERSION=1.65.0
RUN npx -y playwright-core@${PLAYWRIGHT_VERSION} install --with-deps chromium   && chmod -R a+rX /opt/ms-playwright   && rm -rf /var/lib/apt/lists/*
