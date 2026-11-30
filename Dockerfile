FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
# Monta un volumen persistente en /data
ENV DATABASE_PATH=/data/vecinpago.db
EXPOSE 3000
CMD ["npm", "start"]
