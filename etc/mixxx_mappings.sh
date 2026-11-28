#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p public

mixxx_revision=fae4009a0ba0762db4a54dc02e6e885331a76999
if [ -f public/controllers/.mixxx-revision ] &&
   [ "$(cat public/controllers/.mixxx-revision)" = "$mixxx_revision" ]; then
    node etc/controller-manifest.mjs
    exit
fi

controller_checkout=$(mktemp -d)
controller_stage=""
trap 'rm -rf "$controller_checkout" "$controller_stage" "${controller_stage:+${controller_stage}-previous}"' EXIT
controller_stage=$(mktemp -d ".controllers-stage.XXXXXX")

git init --quiet "$controller_checkout"
git -C "$controller_checkout" sparse-checkout set res/controllers
git -C "$controller_checkout" fetch --quiet --depth 1 --filter=blob:none \
    https://github.com/mixxxdj/mixxx.git "$mixxx_revision"
git -C "$controller_checkout" checkout --quiet --detach FETCH_HEAD
cp -R "$controller_checkout/res/controllers/." "$controller_stage"
node etc/controller-manifest.mjs "$controller_stage"
printf '%s\n' "$mixxx_revision" > "$controller_stage/.mixxx-revision"

# Replace the old cache only after the download and manifest both succeed.
node --input-type=module - "$controller_stage" <<'JS'
import { existsSync, renameSync } from "node:fs";
const target = "public/controllers";
const backup = process.argv[2] + "-previous";
if (existsSync(target)) renameSync(target, backup);
try {
    renameSync(process.argv[2], target);
} catch (error) {
    if (existsSync(backup)) renameSync(backup, target);
    throw error;
}
JS
