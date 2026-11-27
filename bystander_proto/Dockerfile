FROM node:20-slim

WORKDIR /app

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm install --production=false

# Copy source
COPY . .

# Build server fresh every time
RUN rm -rf dist && npx tsc --project tsconfig.server.json

# Expose port
EXPOSE 10000

# Start server
CMD ["node", "dist/server/index.js"]
