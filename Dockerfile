FROM node:24-slim

WORKDIR /app

# Install dependencies first for better layer caching
COPY package*.json ./
RUN npm ci

# Copy application source
COPY . .

# Build Next.js production bundle
RUN npm run build

# Ensure data directory exists and is writable by Hugging Face non-root user (uid 1000)
RUN mkdir -p /app/data && chmod -R 777 /app/data && chmod -R a+rX /app

ENV NODE_ENV=production
ENV PORT=7860
ENV HOSTNAME=0.0.0.0
ENV DATA_DIR=/app/data

EXPOSE 7860

CMD ["npm", "run", "start", "--", "-p", "7860", "-H", "0.0.0.0"]
