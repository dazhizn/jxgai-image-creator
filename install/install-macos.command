#!/bin/bash
# JXG GPT Image Creator installer for macOS.
# Downloads the release assets from the CNB mirror, verifies SHA256, copies
# them into <Vault>/.obsidian/plugins/jxgai-image-creator and enables the plugin.
# Tested with the system /bin/bash 3.2 and the tools built into macOS
# (curl, shasum, perl with JSON::PP). No Homebrew packages required.
set -u

VERSION="2.0.10"
PLUGIN_ID="jxgai-image-creator"
PLUGIN_NAME="JXG GPT Image Creator"
BASE_URL="https://cnb.cool/dazhizn.ocg/jxgai-image-creator/-/releases/download/${VERSION}"
NONINTERACTIVE="${JXG_NONINTERACTIVE:-0}"

say() { printf '%s\n' "$*"; }
fail() { printf '\n[失败] %s\n' "$*" >&2; exit 1; }

need_cmd() { command -v "$1" >/dev/null 2>&1 || fail "缺少系统命令：$1"; }
for c in curl perl; do need_cmd "$c"; done
if command -v shasum >/dev/null 2>&1; then
    sha256_of() { shasum -a 256 "$1" | awk '{print $1}' | tr -d '\\'; }
elif command -v sha256sum >/dev/null 2>&1; then
    sha256_of() { sha256sum "$1" | awk '{print $1}' | tr -d '\\'; }
else
    fail "缺少 shasum / sha256sum 命令。"
fi

say "============================================"
say " $PLUGIN_NAME 一键安装器 (macOS)"
say " 版本: $VERSION   下载源: CNB 镜像"
say "============================================"

# ---------- 1. 选择 Vault ----------
vault_path=""
if [ -n "${JXG_VAULT_PATH:-}" ]; then
    vault_path="$JXG_VAULT_PATH"
else
    cfg="$HOME/Library/Application Support/obsidian/obsidian.json"
    vaults_raw=""
    if [ -f "$cfg" ]; then
        vaults_raw="$(perl -MJSON::PP -0777 -e '
            my $file = shift;
            open my $fh, "<:raw", $file or exit 0;
            local $/; my $raw = <$fh>; close $fh;
            my $d = eval { decode_json($raw) };
            exit 0 if $@ || ref($d) ne "HASH";
            my $v = $d->{vaults} || {};
            for my $k (sort keys %$v) {
                my $p = $v->{$k}{path};
                next unless defined $p && length $p;
                my $open = $v->{$k}{open} ? 1 : 0;
                print "$open\t$p\n";
            }
        ' "$cfg")"
    fi

    if [ -z "$vaults_raw" ]; then
        [ "$NONINTERACTIVE" = "1" ] && fail "未找到 Obsidian 配置，且未指定 JXG_VAULT_PATH。"
        say "未自动找到 Obsidian 仓库。"
        printf '请输入 Vault 文件夹完整路径（包含 .obsidian 的文件夹）：'
        IFS= read -r vault_path || true
        vault_path="${vault_path%\"}"
        vault_path="${vault_path#\"}"
        [ -n "$vault_path" ] || fail "未输入 Vault 路径。"
    else
        count="$(printf '%s\n' "$vaults_raw" | grep -c .)"
        if [ "$count" -eq 1 ]; then
            vault_path="$(printf '%s\n' "$vaults_raw" | cut -f2-)"
        else
            say "检测到多个 Vault："
            i=0
            default_idx=1
            while IFS=$'\t' read -r is_open vp; do
                i=$((i + 1))
                suffix=""
                if [ "$is_open" = "1" ]; then
                    suffix=" (当前打开)"
                    default_idx=$i
                fi
                printf '  [%d] %s%s\n' "$i" "$vp" "$suffix"
            done <<EOF
$vaults_raw
EOF
            if [ "$NONINTERACTIVE" = "1" ]; then
                sel="$default_idx"
            else
                printf '请输入要安装的序号（直接回车 = %d）：' "$default_idx"
                IFS= read -r sel || true
                [ -z "$sel" ] && sel="$default_idx"
            fi
            case "$sel" in
                ''|*[!0-9]*) fail "无效的序号：$sel" ;;
            esac
            if [ "$sel" -lt 1 ] || [ "$sel" -gt "$count" ]; then
                fail "序号超出范围：$sel"
            fi
            vault_path="$(printf '%s\n' "$vaults_raw" | sed -n "${sel}p" | cut -f2-)"
        fi
    fi
fi

case "$vault_path" in
    "~/"*) vault_path="$HOME/${vault_path#\~/}" ;;
esac

[ -d "$vault_path" ] || fail "Vault 路径不存在：$vault_path"
obsidian_dir="$vault_path/.obsidian"
[ -d "$obsidian_dir" ] || fail "该文件夹不是 Obsidian Vault（缺少 .obsidian）：$vault_path"
say "目标 Vault：$vault_path"

# ---------- 2. 确认 Obsidian 已退出 ----------
if pgrep -x "Obsidian" >/dev/null 2>&1; then
    if [ "$NONINTERACTIVE" = "1" ]; then
        fail "检测到 Obsidian 正在运行，请先完全退出 Obsidian 后重试。"
    fi
    say "[!] 检测到 Obsidian 正在运行。"
    say "    请先完全退出 Obsidian（⌘Q），否则配置可能被覆盖、插件也不会立即生效。"
    while pgrep -x "Obsidian" >/dev/null 2>&1; do
        printf '退出 Obsidian 后按回车继续（输入 Q 取消安装）：'
        IFS= read -r ans || ans="Q"
        case "$ans" in [Qq]) fail "已取消安装。" ;; esac
    done
fi

# ---------- 3. 下载并校验 ----------
tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/jxg-install.XXXXXX")" || fail "无法创建临时目录。"
cleanup() { rm -rf "$tmp_dir"; }
trap cleanup EXIT

download_verify() {
    name="$1"
    expected="$2"
    dest="$tmp_dir/$name"
    say "下载 $name ..."
    curl -fsSL --connect-timeout 15 --max-time 120 -o "$dest" "$BASE_URL/$name" \
        || fail "下载失败：$BASE_URL/$name（请检查网络后重试）。"
    actual="$(sha256_of "$dest")"
    [ "$actual" = "$expected" ] || fail "校验失败：$name 的 SHA256 不匹配（下载可能被中断或文件被篡改）。"
}

download_verify manifest.json "8691351c7f3b24efe7eaa44453a1af1e20b1e182df739d0551255242bd733fbf"
download_verify main.js       "494557ddef049003143d7dff376eafb4a8032c6a5581ae224b6072c7aed32b76"
download_verify styles.css    "7384eec55cb31fcb5c6dc7193977f23a312141e9b65a77107da9a68f21fb7873"

m_id="$(perl -MJSON::PP -0777 -e 'my $d = eval { decode_json(<>) }; exit 1 if $@ || ref($d) ne "HASH"; print($d->{id} // "")' "$tmp_dir/manifest.json")" || fail "无法解析 manifest.json。"
m_ver="$(perl -MJSON::PP -0777 -e 'my $d = eval { decode_json(<>) }; exit 1 if $@ || ref($d) ne "HASH"; print($d->{version} // "")' "$tmp_dir/manifest.json")" || fail "无法解析 manifest.json。"
[ "$m_id" = "$PLUGIN_ID" ] && [ "$m_ver" = "$VERSION" ] || fail "manifest.json 与预期不符（id=$m_id, version=$m_ver）。"

# ---------- 4. 复制到插件目录（保留已有 data.json 等用户数据） ----------
plugin_dir="$obsidian_dir/plugins/$PLUGIN_ID"
mkdir -p "$plugin_dir" || fail "无法创建插件目录：$plugin_dir"
for f in manifest.json main.js styles.css; do
    cp -f "$tmp_dir/$f" "$plugin_dir/$f" || fail "写入失败：$plugin_dir/$f"
done

# ---------- 5. 合并写入 community-plugins.json ----------
list_path="$obsidian_dir/community-plugins.json"
merge_result="$(perl -MJSON::PP -0777 -e '
    my ($file, $id) = @ARGV;
    my @list = ();
    if (-f $file) {
        open my $in, "<:raw", $file or die "无法读取 $file\n";
        local $/; my $raw = <$in>; close $in;
        if (defined $raw && $raw =~ /\S/) {
            my $d = eval { decode_json($raw) };
            die "无法解析 community-plugins.json\n" if $@ || ref($d) ne "ARRAY";
            @list = @$d;
        }
    }
    my $changed = 0;
    unless (grep { defined $_ && $_ eq $id } @list) {
        push @list, $id;
        $changed = 1;
    }
    if ($changed || !-f $file) {
        open my $out, ">:raw", $file or die "无法写入 $file\n";
        print $out encode_json(\@list);
        close $out;
    }
    print $changed ? "changed" : "unchanged";
' "$list_path" "$PLUGIN_ID")" || fail "更新 community-plugins.json 失败：$list_path"

say ""
say "[完成] $PLUGIN_NAME $VERSION 已安装到："
say "       $plugin_dir"
if [ "$merge_result" = "changed" ]; then
    say "       已在 community-plugins.json 中启用该插件。"
fi
say ""
say "下一步："
say "  1. 启动 Obsidian。"
say "  2. 若插件未自动启用：设置 → 第三方插件 → 关闭受限模式 → 在已安装插件中启用 $PLUGIN_NAME。"
say "  3. 点击左侧 Ribbon「GPT Image 创作」，或在命令面板运行 JXG GPT Image Creator 相关命令。"
say ""
say "以后更新：重新下载并运行新版安装器即可（会保留插件设置）。"

if [ "$NONINTERACTIVE" != "1" ]; then
    say ""
    printf '按回车退出...'
    IFS= read -r _ || true
    say ""
fi
