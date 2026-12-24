#!/bin/sh
# Puts public/ online: https://zaodevz.github.io/zocial/ (commit first)
set -e
export GH_TOKEN=$(gh auth token -u ZAODEVZ)
push() { git -c credential.helper= -c credential.helper='!gh auth git-credential' push "$@"; }
push origin main
push origin "$(git subtree split --prefix public):refs/heads/gh-pages"
