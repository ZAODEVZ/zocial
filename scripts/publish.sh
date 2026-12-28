#!/bin/sh
# Puts public/ from main online at https://zocial.songchainn.com/ (merge to main and commit first).
# "sh scripts/publish.sh moved" also puts moved/ at the old address, which sends people to the new one.
# Zocial has its own address because casual mode and Hypersnap keep a key in the browser, and every site on zaodevz.github.io shares one browser storage.
set -e
cd "$(dirname "$0")/.."
[ "$(git branch --show-current)" = main ] || { echo 'Not published: check out main first, with the work merged into it.' >&2; exit 1; }
[ -z "$(git status --porcelain -- public moved)" ] || { echo 'Not published: public/ or moved/ has changes that are not committed.' >&2; exit 1; }
export GH_TOKEN=$(gh auth token -u ZAODEVZ)
push() { git -c credential.helper= -c credential.helper='!gh auth git-credential' push "$@"; }
push origin main
(cd public && vercel deploy --prod --yes --scope tres4)
[ "$1" != moved ] || push --force-with-lease origin "$(git subtree split --prefix moved main):refs/heads/gh-pages"
