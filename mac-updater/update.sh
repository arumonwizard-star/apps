#!/bin/bash
# アプリ置き場の自動更新（Mac）
#  GitHub arumonwizard-star/apps の main が新しくなっていたら、Mac のアプリに反映する。
#  Light Operator の見張り役から5分ごとに呼ばれる。画面・通知は一切出さない。
A="$HOME/Applications"; D="$A/.apps-updater"
mkdir -p "$D"; cd "$D" || exit 0
export PATH="/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
log() { echo "[$(date '+%m/%d %H:%M:%S')] $*" >> update.log; }
# 二重に動かない
mkdir lock 2>/dev/null || { [ -n "$(find lock -maxdepth 0 -mmin +30 2>/dev/null)" ] && rm -rf lock && mkdir lock; } || exit 0
# 古い版の扱い：アプリごとに「ひとつ前の版」だけを隠しフォルダ（.apps-updater/prev）に残し、それより古いものは消す
#  （名前の末尾に .prev を付けて置くので、Dock や「このアプリで開く」に二重に出ない。戻すときは .prev を外して入れ替えるだけ）
keep_prev() {
  local x="$1.old" n; n=$(basename "$1")
  [ -e "$x" ] || return 0
  mkdir -p "$D/prev" && rm -rf "$D/prev/$n.prev" && mv "$x" "$D/prev/$n.prev" && log "ひとつ前の版を残しました: $n"
}
cleanup_old() {
  [ -d "$D/old" ] && rm -rf "$D/old" && log "古い版を消しました"
  for x in "$A"/*.app.old; do [ -e "$x" ] || continue; [ -d "${x%.old}" ] && keep_prev "${x%.old}"; done
  rm -rf "$D"/*-new "$D"/*.zip "$D"/*.tmp 2>/dev/null
}
trap 'cleanup_old 2>/dev/null; rm -rf "$D/lock" "$D/tmp"' EXIT

# Alien Lab（Mac アプリ）がまだ無ければ入れる。入ったあとはアプリが自分で新しい版に入れ替わる
AL="$A/Alien Lab.app"
ALNEED=0
if [ ! -d "$AL" ]; then ALNEED=1
elif ! pgrep -f "Alien Lab.app/Contents/MacOS" >/dev/null 2>&1; then
  # 閉じているときに新しい版があれば入れ替える
  ALV=$(defaults read "$AL/Contents/Info" CFBundleShortVersionString 2>/dev/null)
  ALL=$(curl -fsSL -m 15 https://github.com/arumonwizard-star/apps/releases/download/alien-lab/latest.json 2>/dev/null | sed -n 's/.*"version":"\([0-9.]*\)".*/\1/p')
  [ -n "$ALL" ] && [ -n "$ALV" ] && [ "$ALL" != "$ALV" ] && [ "$(printf '%s\n%s\n' "$ALV" "$ALL" | sort -V | tail -1)" = "$ALL" ] && ALNEED=1
fi
if [ "$ALNEED" = 1 ]; then
  if curl -fsSL -m 600 -o "$D/alienlab.zip" https://github.com/arumonwizard-star/apps/releases/download/alien-lab/Alien-Lab.zip; then
    rm -rf "$D/alienlab-new" && mkdir -p "$D/alienlab-new" && ditto -x -k "$D/alienlab.zip" "$D/alienlab-new" \
      && [ -d "$D/alienlab-new/Alien Lab.app" ] && ! pgrep -f "Alien Lab.app/Contents/MacOS" >/dev/null 2>&1 \
      && rm -rf "$AL.old" && { [ ! -d "$AL" ] || mv "$AL" "$AL.old"; } && mv "$D/alienlab-new/Alien Lab.app" "$AL" && keep_prev "$AL" && xattr -dr com.apple.quarantine "$AL" 2>/dev/null
    [ -d "$AL.old" ] && [ ! -d "$AL" ] && mv "$AL.old" "$AL"
    [ -d "$AL" ] && log "Alien Lab を入れました（$(defaults read "$AL/Contents/Info" CFBundleShortVersionString 2>/dev/null)）" && /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$AL" 2>/dev/null
    rm -rf "$D/alienlab-new" "$D/alienlab.zip"
  fi
fi

# 以前の名前（取り込み）のアプリと、その記録・設定を片付ける（閉じているときだけ）
OLDTK="$A/取り込み.app"
if [ -d "$OLDTK" ] && ! pgrep -f "取り込み.app/Contents/MacOS/Torikomi" >/dev/null 2>&1; then
  rm -rf "$OLDTK" "$HOME/Library/Application Support/取り込み" "$HOME/Library/Logs/取り込み.log" \
    "$HOME/Library/WebKit/jp.yuito.torikomi" "$HOME/Library/Caches/jp.yuito.torikomi" "$HOME/Library/HTTPStorages/jp.yuito.torikomi" \
    "$HOME/Library/Saved Application State/jp.yuito.torikomi.savedState"
  defaults delete jp.yuito.torikomi >/dev/null 2>&1
  log "以前の 取り込み.app を片付けました"
fi

# MAX Downloader（Mac アプリ）がまだ無い・閉じていて新しい版があるときに入れる（開いている間はアプリが自分で入れ替わる）
MD="$A/MAX Downloader.app"
MDPAT="MAX Downloader.app/Contents/MacOS/MAXDownloader"
MDNEED=0
if [ ! -d "$MD" ]; then MDNEED=1
elif ! pgrep -f "$MDPAT" >/dev/null 2>&1; then
  MDV=$(defaults read "$MD/Contents/Info" CFBundleShortVersionString 2>/dev/null)
  MDL=$(curl -fsSL -m 15 https://github.com/arumonwizard-star/apps/releases/download/max-downloader/latest.json 2>/dev/null | sed -n 's/.*"version":"\([0-9.]*\)".*/\1/p')
  [ -n "$MDL" ] && [ -n "$MDV" ] && [ "$MDL" != "$MDV" ] && [ "$(printf '%s\n%s\n' "$MDV" "$MDL" | sort -V | tail -1)" = "$MDL" ] && MDNEED=1
fi
if [ "$MDNEED" = 1 ]; then
  if curl -fsSL -m 900 -o "$D/maxdl.zip" https://github.com/arumonwizard-star/apps/releases/download/max-downloader/MAX-Downloader.zip; then
    rm -rf "$D/maxdl-new" && mkdir -p "$D/maxdl-new" && ditto -x -k "$D/maxdl.zip" "$D/maxdl-new" \
      && [ -d "$D/maxdl-new/MAX Downloader.app" ] && ! pgrep -f "$MDPAT" >/dev/null 2>&1 \
      && rm -rf "$MD.old" && { [ ! -d "$MD" ] || mv "$MD" "$MD.old"; } && mv "$D/maxdl-new/MAX Downloader.app" "$MD" && keep_prev "$MD" && xattr -dr com.apple.quarantine "$MD" 2>/dev/null
    [ -d "$MD.old" ] && [ ! -d "$MD" ] && mv "$MD.old" "$MD"
    [ -d "$MD" ] && log "MAX Downloader を入れました（$(defaults read "$MD/Contents/Info" CFBundleShortVersionString 2>/dev/null)）" && /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$MD" 2>/dev/null
    rm -rf "$D/maxdl-new" "$D/maxdl.zip"
  fi
fi

# Voice FIX（Logic / Final Cut 用のプラグイン）。使用中のソフトは次の起動から新しい版になる
DC="$HOME/Library/Audio/Plug-Ins/Components/Voice FIX.component"
DCV=$(defaults read "$DC/Contents/Info" CFBundleShortVersionString 2>/dev/null)
DCL=$(curl -fsSL -m 15 https://github.com/arumonwizard-star/apps/releases/download/voice-fix/latest.json 2>/dev/null | sed -n 's/.*"version":"\([0-9.]*\)".*/\1/p')
if [ -n "$DCL" ] && [ "$DCL" != "$DCV" ]; then
  if curl -fsSL -m 900 -o "$D/voicefix.zip" https://github.com/arumonwizard-star/apps/releases/download/voice-fix/Voice-FIX.zip; then
    rm -rf "$D/voicefix-new" && mkdir -p "$D/voicefix-new" "$D/prev" "$(dirname "$DC")" && ditto -x -k "$D/voicefix.zip" "$D/voicefix-new"
    if [ -d "$D/voicefix-new/Voice FIX.component" ]; then
      xattr -dr com.apple.quarantine "$D/voicefix-new/Voice FIX.component" 2>/dev/null
      # ひとつ前の版は、ソフトに読まれない隠しフォルダに残す
      [ -d "$DC" ] && rm -rf "$D/prev/Voice FIX.component.prev" && mv "$DC" "$D/prev/Voice FIX.component.prev"
      mv "$D/voicefix-new/Voice FIX.component" "$DC" && log "Voice FIX を入れました（$DCL）"
      [ -d "$DC" ] || mv "$D/prev/Voice FIX.component.prev" "$DC"
      killall -9 AudioComponentRegistrar 2>/dev/null
    fi
    rm -rf "$D/voicefix-new" "$D/voicefix.zip"
  fi
fi

# X-FILE 元ファイル（Mac アプリ）は使わなくなったので、入っていればゴミ箱へ（ダウンロードは MAX Downloader が行う）
XO="$A/X-FILE 元ファイル.app"
if [ -d "$XO" ]; then
  pkill -f "X-FILE 元ファイル.app/Contents/MacOS/XFileOriginals" 2>/dev/null
  sleep 1
  mv "$XO" "$HOME/.Trash/X-FILE 元ファイル $(date +%Y%m%d%H%M%S).app" 2>/dev/null && log "X-FILE 元ファイルをゴミ箱へ入れました"
fi

# 最新の版の確認：回数制限のある API ではなく、コミットの一覧（Atom）から読む。取れないときだけ API を使う
SHA=$(curl -fsS -m 15 https://github.com/arumonwizard-star/apps/commits/main.atom 2>/dev/null | grep -o 'Grit::Commit/[0-9a-f]\{40\}' | head -1 | sed 's#.*/##')
[ -n "$SHA" ] || SHA=$(curl -fsS -m 15 -H "Accept: application/vnd.github.sha" https://api.github.com/repos/arumonwizard-star/apps/commits/main 2>/dev/null) || { log "最新の版を確認できません"; exit 0; }
case "$SHA" in *[!0-9a-f]*|"") exit 0;; esac
[ "$SHA" = "$(cat sha 2>/dev/null)" ] && exit 0

rm -rf tmp; mkdir tmp
curl -fsSL -m 300 "https://codeload.github.com/arumonwizard-star/apps/tar.gz/$SHA" | tar xzf - -C tmp --strip-components 1 || { log "取得に失敗"; exit 0; }
S="$D/tmp"
FAIL=0
# 中身が違うファイルだけ上書きする（消すことはしない）。3つ目以降は入れ替えない名前
sync() {
  local src="$1" dst="$2"; shift 2
  [ -d "$src" ] && [ -d "$dst" ] || return 0
  local n=0 f rel skip x
  while IFS= read -r -d '' f; do
    rel="${f#$src/}"; skip=0
    for x in "$@"; do case "/$rel/" in */"$x"/*) skip=1;; esac; done
    [ $skip = 1 ] && continue
    if [ -d "$f" ]; then mkdir -p "$dst/$rel" || FAIL=1; continue; fi
    cmp -s "$f" "$dst/$rel" && continue
    mkdir -p "$(dirname "$dst/$rel")" && cp -p "$f" "$dst/$rel.new" && mv -f "$dst/$rel.new" "$dst/$rel" && n=$((n+1)) || FAIL=1
  done < <(find "$src" -mindepth 1 -print0)
  [ $n -gt 0 ] && log "反映: $dst（$n 個）"
  LASTN=$n
  return 0
}
# 動いているアプリは終了を待たずに開き直す（動いていなければ何もしない）
relaunch() {
  local app="$1" pat="$2" i
  pgrep -f "$pat" >/dev/null 2>&1 || return 0
  pkill -f "$pat" 2>/dev/null
  for i in 1 2 3 4 5 6 7 8 9 10; do pgrep -f "$pat" >/dev/null 2>&1 || break; sleep 1; done
  pgrep -f "$pat" >/dev/null 2>&1 && pkill -9 -f "$pat" 2>/dev/null
  sleep 1; open -g "$app" && log "開き直し: $app"
}

# Light Operator（見張り役 supervisor.sh と鍵は入れ替えない）
sync "$S/light-operator" "$A/.lightoperator/engine" supervisor.sh opkey.txt topic.txt cloudflared
# CH Cut（プリセットはアプリ側で書き換わるので入れ替えない）
sync "$S/ch-cut" "$A/CHCut" presets __pycache__
# ARA安全装置・X-FILE 同期
sync "$S/ara-safety/ARA安全装置.app" "$A/ARA安全装置.app"; [ "${LASTN:-0}" -gt 0 ] && relaunch "$A/ARA安全装置.app" "ARA安全装置.app/Contents/MacOS"
sync "$S/xfile-sync/X-FILE 同期.app" "$A/X-FILE 同期.app"; [ "${LASTN:-0}" -gt 0 ] && relaunch "$A/X-FILE 同期.app" "X-FILE 同期.app/Contents/MacOS"
# Gmail（初回は以前の Safari 版を隠しフォルダへ移して入れ替え、アイコンもそのまま引き継ぐ）
G="$S/gmail/Gmail.app"; GA="$A/Gmail.app"; GOLD="$D/prev/Gmail.app.prev"
if [ -x "$G/Contents/MacOS/Gmail" ]; then
  cur=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$GA/Contents/Info.plist" 2>/dev/null)
  if [ "$cur" != "jp.yuito.gmail" ]; then
    if [ -d "$GA" ]; then mv "$GA" "$GA.old" && keep_prev "$GA" || FAIL=1; fi
    if [ ! -e "$GA" ]; then
      ditto "$G" "$GA" && log "Gmail を入れました" || FAIL=1
      # Dock の Gmail を新しいほうに向け直す
      P="$HOME/Library/Preferences/com.apple.dock.plist"; T="$D/dock.plist"; CH=0
      defaults export com.apple.dock "$T" 2>/dev/null && {
        i=0
        while u=$(/usr/libexec/PlistBuddy -c "Print :persistent-apps:$i:tile-data:file-data:_CFURLString" "$T" 2>/dev/null) \
              || /usr/libexec/PlistBuddy -c "Print :persistent-apps:$i" "$T" >/dev/null 2>&1; do
          case "$u" in */Applications/Gmail.app|*/Applications/Gmail.app/)
            /usr/libexec/PlistBuddy -c "Delete :persistent-apps:$i:tile-data:book" "$T" 2>/dev/null
            /usr/libexec/PlistBuddy -c "Set :persistent-apps:$i:tile-data:bundle-identifier jp.yuito.gmail" "$T" 2>/dev/null
            CH=1;; esac
          u=""; i=$((i+1)); [ $i -gt 200 ] && break
        done
        [ $CH = 1 ] && defaults import com.apple.dock "$T" && killall Dock 2>/dev/null && log "Dock の Gmail を差し替え"
        rm -f "$T"
      }
    fi
  else
    sync "$G" "$GA"; [ "${LASTN:-0}" -gt 0 ] && relaunch "$GA" "Gmail.app/Contents/MacOS"
  fi
  [ -d "$G/Contents/_CodeSignature" ] || rm -rf "$GA/Contents/_CodeSignature"
  # アイコン（以前の Gmail のものを使う）
  if [ -d "$GA" ] && [ ! -f "$GA/Contents/Resources/AppIcon.icns" ]; then
    ic=""
    [ -f "$D/gmail-icon.icns" ] && ic="$D/gmail-icon.icns"
    [ -z "$ic" ] && [ -d "$GOLD" ] && ic=$(find "$GOLD/Contents/Resources" -maxdepth 1 -name '*.icns' 2>/dev/null | head -1)
    if [ -n "$ic" ]; then
      [ "$ic" != "$D/gmail-icon.icns" ] && cp "$ic" "$D/gmail-icon.icns"
      mkdir -p "$GA/Contents/Resources" && cp "$ic" "$GA/Contents/Resources/AppIcon.icns" && touch "$GA" && log "Gmail のアイコンを設定"
    fi
  fi
fi

# テロップパレット（無ければ入れる。あれば中身だけ入れ替える。開き直しはアプリが自分で行う）
T="$S/telop-palette/テロップパレット.app"; TA="$A/テロップパレット.app"
if [ -f "$T/Contents/MacOS/TelopPalette" ]; then
  if [ ! -d "$TA" ]; then
    ditto "$T" "$TA" && chmod +x "$TA/Contents/MacOS/TelopPalette" && xattr -dr com.apple.quarantine "$TA" 2>/dev/null
    [ -d "$TA" ] && log "テロップパレット を入れました" && /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$TA" 2>/dev/null || FAIL=1
  else
    sync "$T" "$TA" TelopPalette
  fi
fi

# 台本カラー（無ければ入れる。あれば中身だけ入れ替える。許可が外れないよう実行ファイルは入れ替えない）
C="$S/daihon-color/台本カラー.app"; CA="$A/台本カラー.app"
if [ -f "$C/Contents/MacOS/DaihonColor" ]; then
  if [ ! -d "$CA" ]; then
    ditto "$C" "$CA" && chmod +x "$CA/Contents/MacOS/DaihonColor" && xattr -dr com.apple.quarantine "$CA" 2>/dev/null
    [ -d "$CA" ] && log "台本カラー を入れました" && /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$CA" 2>/dev/null || FAIL=1
  else
    sync "$C" "$CA" DaihonColor
  fi
fi

# この仕組み自体
SELF=0
if [ -f "$S/mac-updater/update.sh" ] && ! cmp -s "$S/mac-updater/update.sh" "$D/update.sh"; then
  cp "$S/mac-updater/update.sh" "$D/update.sh.new" && chmod +x "$D/update.sh.new" && mv "$D/update.sh.new" "$D/update.sh" && SELF=1
fi

[ $FAIL = 0 ] || { log "一部の反映に失敗（次回やり直し）"; exit 0; }
# この仕組み自体が新しくなったときは、新しい手順でもう一度取り込む（次回の実行）
[ $SELF = 1 ] && { log "更新の仕組みを入れ替え（次回あらためて反映）"; exit 0; }
echo "$SHA" > sha
log "版 $SHA に更新"
tail -n 300 update.log > update.log.tmp && mv update.log.tmp update.log
exit 0
