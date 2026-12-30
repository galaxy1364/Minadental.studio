# Build from a clean repository checkout. Inject credentials at runtime only.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json firebase-applet-config.json capacitor.config.json ios-ipa-manifest.json twa-manifest.json ./
COPY src/ ./src/
COPY public/ ./public/
COPY scripts/generate-tooth-icons.mjs ./scripts/
RUN node scripts/generate-tooth-icons.mjs && ./node_modules/.bin/vite build && test -s dist/index.html

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
COPY --from=build /app/src ./src
COPY package.json tsconfig.json server.ts firebase-applet-config.json capacitor.config.json ios-ipa-manifest.json twa-manifest.json ./
COPY docs/compliance/control-matrix.json ./docs/compliance/
RUN mkdir /app/.minadental-runtime && chown node:node /app/.minadental-runtime
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/ready',{signal:AbortSignal.timeout(4000)}).then(async r=>{if(!r.ok||!(await r.json()).dbOk)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","--import","tsx","server.ts"]
