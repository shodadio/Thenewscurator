# Dependencies come from the committed bun.lock, never from floating semver ranges: a rebuild
# months from now has to produce the React 19 / Vite 8 tree that was actually tested. The bun
# version is pinned to the one CI verifies with, because `oven/bun:1` would drift ahead of it
# and resolve the lockfile with a compiler CI never ran.
#
# Both base images come from Google's Docker Hub mirror rather than from Docker Hub itself. The
# hosts that build this image share their addresses with other builds, so an anonymous pull from
# Docker Hub comes back 429 Too Many Requests and the build dies before its first step runs. The
# mirror serves the same digests under the same tags, cached where that limit does not apply.
FROM mirror.gcr.io/oven/bun:1.4.4 AS build

WORKDIR /app

# A full Git SHA is shown as the build's commit. Builds without history carry a separate snapshot id.
# A host that builds this Dockerfile itself names the commit under its own variable, so each common
# name is offered as an argument: whichever one the host passes is the one the build reads.
ARG SOURCE_COMMIT=""
ARG SOURCE_BUILD_ID=""
ARG GIT_COMMIT=""
ARG GITHUB_SHA=""
ARG COMMIT_SHA=""
ARG SOURCE_VERSION=""
ENV SOURCE_COMMIT=$SOURCE_COMMIT
ENV SOURCE_BUILD_ID=$SOURCE_BUILD_ID

# An optional one-line release note, shown in the app's update notice. Empty is normal.
ARG RELEASE_NOTE=""
ENV RELEASE_NOTE=$RELEASE_NOTE

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
# Name a real commit when the context carries one. This image has no git binary, so the checkout is
# read directly instead of with `git rev-parse`: a host that builds from a clone but passes no
# argument would otherwise fall back to a snapshot id and never name the commit it is running.
RUN set -eu; \
    commit=""; \
    for candidate in "${SOURCE_COMMIT}" "${GIT_COMMIT}" "${GITHUB_SHA}" "${COMMIT_SHA}" "${SOURCE_VERSION}"; do \
      if [ -z "$commit" ] && printf '%s' "$candidate" | grep -Eq '^[0-9a-fA-F]{40}$'; then commit="$candidate"; fi; \
    done; \
    if [ -z "$commit" ] && [ -e .git ]; then commit="$(bun scripts/git-commit.ts || true)"; fi; \
    build_id="${SOURCE_BUILD_ID}"; \
    if [ -z "$commit" ] && [ -z "$build_id" ]; then build_id="$(bun scripts/tree-stamp.ts)"; fi; \
    if [ -n "$commit" ]; then echo "Stamping the bundle with commit $commit"; else echo "Stamping source snapshot ${build_id:-$commit}"; fi; \
    SOURCE_COMMIT="$commit" SOURCE_BUILD_ID="$build_id" bun run build && bun run check:stamp && rm -rf .git

FROM mirror.gcr.io/library/node:22-slim

WORKDIR /app
# The tree belongs to the image's own unprivileged user, not to root. The app writes exactly one
# thing while it runs — its optional spend tally, beside the code in /app — and the tally is
# best-effort, so owning the tree is what keeps that working without a writable volume. WORKDIR
# makes /app as root and `COPY --chown` gives away the files without the directory holding them,
# so the directory itself is handed over as well: a new file is created in /app, not in a file.
RUN chown node:node /app
COPY --from=build --chown=node:node /app ./

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

# Everything above this line runs at build time as root; from here the server itself does not.
USER node

# tsx is already installed beside the code, so npm has nothing to resolve here: `npx` would load
# npm's own tree — a package manager in a container that installs nothing — before it starts the
# server at all. Node loads the same tsx loader directly, in one process, from the first moment.
CMD ["node", "--import", "tsx", "server.ts"]
