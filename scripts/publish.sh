#!/bin/sh
# Puts public/ from main online: https://zaodevz.github.io/zocial/ (merge to main and commit first)
set -e
cd "$(dirname "$0")/.."
[ "$(git branch --show-current)" = main ] || { echo 'Not published: check out main first, with the work merged into it.' >&2; exit 1; }
[ -z "$(git status --porcelain -- public)" ] || { echo 'Not published: public/ has changes that are not committed.' >&2; exit 1; }
export GH_TOKEN=$(gh auth token -u ZAODEVZ)
push() { git -c credential.helper= -c credential.helper='!gh auth git-credential' push "$@"; }
push origin main
push origin "$(git subtree split --prefix public main):refs/heads/gh-pages"
