FROM denoland/deno:alpine

WORKDIR /app

COPY deno.json deno.lock ./
COPY src/ ./src/

RUN deno cache --frozen ./src/main.ts || deno cache ./src/main.ts

ENV PORT=8000
EXPOSE 8000

CMD ["run", "--allow-net", "--allow-read", "--allow-env", "./src/main.ts"]