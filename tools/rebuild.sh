#!/bin/sh
# full build of index.html: base + journal swap, then every patch in order
set -e
cd /home/claude && python3 build.py >/dev/null
for p in patch_act2 patch_today patch_stage3 patch_fix patch_stage4; do python3 al-haset-repo/tools/$p.py; done
cd al-haset-repo && patch -p1 --no-backup-if-mismatch -s < tools/mesira_index.patch && echo "mesira OK"
python3 /home/claude/al-haset-repo/tools/patch_gcal.py
python3 /home/claude/al-haset-repo/tools/patch_mesira2.py
