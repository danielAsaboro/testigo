# One image for every role in the leak test: Tor, the seeder, the uploader and
# the packet sniffer. Build context is the project root.
FROM node:24-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends tor tcpdump ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/authorship/package.json packages/authorship/
RUN npm ci --omit=dev

COPY packages packages
COPY src src
COPY leak-test leak-test

# Fail the build early if the proving files were not fetched on the host.
RUN test -f packages/authorship/artifacts/semaphore-16.zkey
