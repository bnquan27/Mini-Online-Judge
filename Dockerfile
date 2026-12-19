FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM mcr.microsoft.com/dotnet/sdk:8.0-bookworm-slim AS dotnet
FROM node:24-trixie-slim AS tools
RUN apt-get update && apt-get install -y --no-install-recommends rustc libc6-dev gcc golang-go openjdk-21-jdk-headless libicu76 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=dotnet /usr/share/dotnet /usr/share/dotnet
ENV DOTNET_ROOT=/usr/share/dotnet DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 GOMAXPROCS=2 CGO_ENABLED=0
RUN ln -s /usr/share/dotnet/dotnet /usr/bin/dotnet && npm install -g typescript@5.9.3 @types/node@24 && GOCACHE=/opt/go-cache go build std
RUN echo '-nologo -target:exe -out:Main.dll' > /opt/build.rsp && for dll in /usr/share/dotnet/packs/Microsoft.NETCore.App.Ref/*/ref/net8.0/*.dll; do echo "-r:$dll" >> /opt/build.rsp; done && echo '{"runtimeOptions":{"tfm":"net8.0","framework":{"name":"Microsoft.NETCore.App","version":"8.0.0"}}}' > /opt/Main.runtimeconfig.json

FROM tools AS servers
RUN apt-get update && apt-get install -y --no-install-recommends clangd libstdc++-14-dev python3 rust-analyzer rust-src cargo gopls && rm -rf /var/lib/apt/lists/*
RUN dotnet tool install --tool-path /opt/csharp csharp-ls --version 0.15.0 && npm install -g typescript-language-server@4.4.1
ADD --checksum=sha256:f435fdf6db3aa0d1598ef0f11f80bb20e09e67009001382719c313eff07de02c https://download.eclipse.org/jdtls/milestones/1.46.1/jdt-language-server-1.46.1-202504011455.tar.gz /tmp/jdtls.tar.gz
RUN mkdir /opt/jdtls && tar xzf /tmp/jdtls.tar.gz -C /opt/jdtls && rm /tmp/jdtls.tar.gz

FROM servers AS lsp
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
ENV HOME=/tmp
COPY src/shared/languages.ts ./shared/
COPY src/lsp.mjs ./
USER node
CMD ["node","lsp.mjs"]

FROM deps AS judge
COPY . .
ARG VITE_LOCAL_DEMO=false
RUN npm run build
ENV STATIC=1 HOST=0.0.0.0
CMD ["npm","run","api"]
