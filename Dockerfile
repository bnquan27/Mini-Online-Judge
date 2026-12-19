FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_LOCAL_DEMO=false
RUN npm run build
ENV STATIC=1 HOST=0.0.0.0
CMD ["npm","run","api"]
