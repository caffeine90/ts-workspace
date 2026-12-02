# syntax=docker/dockerfile:1
# Build/run the @ts-workspace/wg-server WireGuard setup tool.
#
# This container configures the host's WireGuard interface, so it must run
# with elevated privileges (see docker-compose.yml):
#   --privileged --network=host --device=/dev/net/tun
FROM node:26-slim AS base

ENV PNPM_HOME="/root/.local/share/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN npm install -g pnpm@12.25.1

# System tools the WireGuard shell commands rely on.
RUN apt-get update && apt-get install -y --no-install-recommends \
    wireguard-tools \
    iproute2 \
    iptables \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# --- dependencies ---
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/wg-server/package.json ./apps/wg-server/package.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --prefer-offline --filter @ts-workspace/wg-server...

# --- typecheck ---
FROM deps AS check
COPY apps/wg-server/tsconfig.json ./apps/wg-server/
COPY apps/wg-server/src ./apps/wg-server/src
RUN pnpm --filter @ts-workspace/wg-server run typecheck

# --- runtime ---
FROM base AS runtime
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/wg-server/node_modules ./apps/wg-server/node_modules
COPY apps/wg-server/package.json ./apps/wg-server/package.json
COPY apps/wg-server/src ./apps/wg-server/src

# Runs as root so network configuration (wg, iptables, sysctl) works without sudo.
ENTRYPOINT ["node", "--experimental-strip-types", "--experimental-specifier-resolution=node", "apps/wg-server/src/index.ts"]
CMD ["setup", "--help"]
