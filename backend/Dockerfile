FROM node:22-bookworm-slim

WORKDIR /app

# Store Playwright browsers inside a fixed container path so runtime always locates Chromium
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

# Install exact Chromium revision required by @playwright/mcp along with Linux OS shared libraries
RUN npx playwright install --with-deps chromium

COPY src ./src
RUN mkdir -p /app/uploads

EXPOSE 5000
CMD ["npm", "start"]
