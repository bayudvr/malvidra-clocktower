FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV DATA_FILE=/data/towns.json
CMD ["node","src/index.js"]
