# TYFZA1 fork — customization notes

This tree is a fork of [PonWRT-TYFZA1](https://github.com/LeoooChen/PonWRT-TYFZA1)
(RTL9617C / 天翼 TYFZA1 光猫的 OpenWrt 移植). Everything below is the fork's
customization on top of upstream **0.9.5-beta**. It is written to be portable:
every change is a small, self-contained edit so it can be rebased onto newer
releases, and mirrored into the generator branch (see *Persistence*).

Build exactly as upstream does (see `target/linux/rtl9617c/tyfza1-port/README.md`):

```sh
cp target/linux/rtl9617c/tyfza1-port/tyfza1.config .config
./scripts/feeds update -a && ./scripts/feeds install -a
make defconfig
make download -j"$(nproc)"
make -j"$(nproc)"
```

> This fork cannot be compiled on the machine where it was edited (Windows, no
> toolchain). The steps above must be run on the Linux build host; the CI
> **Build firmware** / **Acceptance build** jobs exercise the same path.

## 0. Upstream base: 0.9.5-beta

Synced from `v0.9.4-beta` (`2459005e…`) to `v0.9.5-beta` (`7655bfe5…`). The
openwrt BASE commit is unchanged (`79bc56cb…`) and the argon pin is unchanged,
so nothing under the generated openwrt tree moved — only the port layer. Three
functional files differ between the two tags, all in the port layer:

- `base-files/etc/uci-defaults/92-tyfza1-wireless-country` — a 2.4 GHz radio
  whose AP SSID is `TYFZA1-2.4G` or `PonWRT-2.4G` now defaults to `HT20`
  (was `HE20`); HE20/HE40 stay available for manual selection.
- `files-6.18/drivers/net/ethernet/realtek/rtl9617c-pon-xgpon.c` and
  `rtl9617c-pon.h` — XG-PON OMCC / O6 re-sync fix (new `xgpon_omcc_pending`
  state in the PON private struct).
- `tyfza1-port/VERSION` → `0.9.5-beta`, with `PROVENANCE` and
  `CONFIG_VERSION_NUMBER` bumped to match.

## 1. Theme: maofan replaces argon

- `package/luci-app-tyfza1-pon/Makefile`: `LUCI_DEPENDS` drops
  `+luci-theme-argon +luci-i18n-argon-config-zh-cn`, adds `+luci-theme-maofan`.
- `package/luci-app-tyfza1-pon/root/etc/uci-defaults/95-tyfza1-theme` (new;
  replaces the old `95-tyfza1-argon`): on first boot sets
  `luci.themes.Maofan=/luci-static/maofan` and
  `luci.main.mediaurlbase=/luci-static/maofan`. The guard tests
  `[ -d /www/luci-static/maofan ]` — a path that exists once the theme is
  installed — because a non-zero exit keeps the script and re-runs it every boot.
- `tyfza1.config` / `tyfza1-boot.config`: `luci-theme-argon` → `luci-theme-maofan`.
- `.github/actions/acceptance/action.yml`: asserts `luci-theme-maofan`.
- The vendored `package/luci-theme-argon/` and the `luci_theme_argon` pin in
  `port/sources.lock.json` are left untouched: argon is simply no longer
  selected, so it is not installed. (Removing them is optional cleanup.)

## 2. samba4 panel → unishare

The user wants the upstream **luci-app-samba4 panel** gone, replaced by
**luci-app-unishare + unishare**. Note that the `unishare` core package depends
on `+samba4-server +webdav2`, so the samba *daemon* stays — only the panel is
removed.

- `tyfza1.config` and `port/configs/tyfza1-compat.config`: drop
  `luci-app-samba4` and `luci-i18n-samba4-zh-cn`; add `webdav2`, `unishare`,
  `luci-app-unishare`. `samba4-server` is kept (unishare needs it).
- `base-files/etc/uci-defaults/99-tyfza1-platform-packages`: the pinned
  identity list keeps `samba4-server samba4-libs` (still built/patched locally)
  but drops `luci-app-samba4`.
- `port/luci-patches/119-samba4-share-defaults.patch` deleted (it only tuned
  the removed panel's defaults).
- `port/host-patches/194-samba4-share-defaults.patch` is **kept**: it makes the
  samba daemon skip starting when there are no shares and drops
  `null passwords = yes`. That behaviour matters for the unishare setup, so
  `port/scripts/apply-feed-patches.sh` still applies it.

## 3. honk / lucky / zmesh panels and cores

- `feeds.conf.default` gains five pinned git feeds (names must match `\w+`, so
  `small-package` is named `smallpkg`):
  `small`, `smallpkg`, `lucky`, `zmesh`, `maofan`.
- `tyfza1.config` selects the panels and cores:
  `luci-app-honk` + `honk`, `luci-app-lucky` + `lucky`,
  `luci-app-zmesh` + `zmeshd` + `zmesh-ctl`.
- `.github/actions/acceptance/action.yml` asserts all of them, so CI proves the
  panels actually compile into the image.
- The panels are ordinary LuCI packages. unishare ships a Lua controller, which
  works because the image already has `luci-compat` + `luci-lua-runtime`.

> **geoip/geosite caveat.** The image does not bake any geo data by itself. The
> one exception is `honk`: its upstream `Makefile` hard-depends on
> `+v2ray-geoip +v2ray-geosite`, so selecting the honk core pulls those two
> packages in. To move them to post-install instead, drop those two tokens from
> the `DEPENDS` of `feeds/small/honk/Makefile` (honk ships `update-geo.sh` and
> the runtime feed provides them) — but verify honk-core still starts without
> `geoip.dat` first.

## 4. Firmware name = build date + device model + version

- `target/linux/rtl9617c/image/Makefile`, inside `define Device/tianyi_tyfza1`:
  `DEVICE_IMG_PREFIX := $(shell date +%Y%m%d)-$(1)-$(call sanitize,$(VERSION_NUMBER))`.
  `Device/Default` sets `DEVICE_IMG_PREFIX` from `IMG_PREFIX` first, so this
  immediate override wins; `DEVICE_IMG_NAME` then appends the filesystem and
  image type. Result, e.g.:
  `20261229-tianyi_tyfza1-0.9.5-beta-squashfs-sysupgrade.bin`.
  `$(1)` is the device profile name; the version comes from
  `CONFIG_VERSION_NUMBER` (keep it, `tyfza1-port/VERSION` and
  `tyfza1-port/PROVENANCE` in step with the upstream release).

## 5. Software sources (APK)

- `target/linux/rtl9617c/base-files.mk`: `FeedSourcesAppendAPK` writes the five
  official snapshot feeds `base luci packages routing telephony` under
  `aarch64_cortex-a53` (the `video` feed was dropped).
- **DLLKIDS feed**, forced to `aarch64_cortex-a53`, added offline-capable
  (no dependence on running the setup script at boot):
  - `base-files/etc/apk/repositories.d/customfeeds.list` →
    `https://down.dllkids.xyz/openwrt-feed/25.12/aarch64_cortex-a53/packages.adb`
  - `base-files/etc/apk/keys/dllkids-feed.pub.pem` (its ECDSA P-256 key)
  - `base-files/lib/upgrade/keep.d/tyfza1-dllkids` (both paths survive sysupgrade)
  This is the same content
  `wget -qO- https://down.dllkids.xyz/openwrt-feed/openwrt-feed-setup.sh | sh`
  would write, so re-running that script later stays consistent.
- `/etc/apk/arch` is **not** forced to a53-only. `98-tyfza1-apk-compat` keeps
  `aarch64_cortex-a55` + `aarch64_cortex-a53`: the kernel and the image's own
  packages are a55, while the official/DLLKIDS feeds are a53. Forcing a53-only
  would break management of the image's own a55 packages. "a53 内核" is
  satisfied by pointing the feeds at the a53 directory.

## 6. Default identity and timezone

- `base-files/etc/board.d/02_network`: LAN is `192.168.3.3`
  (`ucidef_set_interface lan device "$lan_ports" ipaddr "192.168.3.3"`), WAN is
  `pon0`. `config_generate` turns the bare address into
  `network.lan.ipaddr='192.168.3.3/24'`.
- `base-files/etc/board.d/04_system`: hostname `TYFZA1`, timezone `SGT-8` /
  `Asia/Singapore`.
- `base-files/etc/uci-defaults/95-tyfza1-timezone`: `SGT-8` / `Asia/Singapore`.
- root password is left empty — the stock `package/base-files/files/etc/shadow`
  already ships `root:::0:99999:7:::`.

## 7. ntfs3 default mount options

An NTFS volume with no fstab entry is mounted through fstools' anonymous path
(`mount_device()` with `m == NULL`), which passes no options. A UCI/hotplug fix
cannot reach that path, so this is a source patch:

- `package/system/fstools/patches/100-tyfza1-ntfs3-mount-defaults.patch` injects
  `rw,relatime,uid=65534,gid=65534,force,iocharset=utf8` for anonymous `ntfs*`
  mounts. An explicit fstab entry still wins. `kmod-fs-ntfs3` is already in the
  device's `DEVICE_PACKAGES`.

## Persistence — do not lose this on "Update from upstream"

`master` is **generated** by the `generator` branch (`flatten.sh` + `edits.py` +
`tree/`); direct edits inside the generated area are overwritten on the next
**Update from upstream** run. To keep this customization alive it must be
mirrored into the generator branch.

**This has been done.** The sibling directory `../generator-update/` holds the
updated `generator`-branch files: an `edits.py` that now carries every edit
below, plus the new `tree/` files. Its `README.md` has the exact copy/push
steps; after pushing, run **Actions → Update from upstream** with
`port_ref = v0.9.5-beta`. Every anchor is a `replace_once`, so a moved upstream
line fails the update loudly instead of shipping a silently different tree.

The mirror maps as follows:

- **New files** → `generator/tree/` (same relative paths):
  `package/luci-app-tyfza1-pon/root/etc/uci-defaults/95-tyfza1-theme`,
  `base-files/etc/apk/repositories.d/customfeeds.list`,
  `base-files/etc/apk/keys/dllkids-feed.pub.pem`,
  `base-files/lib/upgrade/keep.d/tyfza1-dllkids`,
  `package/system/fstools/patches/100-tyfza1-ntfs3-mount-defaults.patch`.
- **Edits to upstream files** → matching rules in `generator/edits.py`:
  `feeds.conf.default`, `base-files.mk`, `image/Makefile`,
  `board.d/02_network`, `board.d/04_system`,
  `uci-defaults/95-tyfza1-timezone`, `uci-defaults/99-tyfza1-platform-packages`,
  `tyfza1.config`, `package/luci-app-tyfza1-pon/Makefile`,
  `.github/actions/acceptance/action.yml`.
- **Deletion** → `port/luci-patches/119-samba4-share-defaults.patch` (removed by
  `edits.py`).

The seed config is rebuilt by `edits.py` from the port's `tyfza1-boot.config` /
`tyfza1-compat.config`, and `edits.py` then applies the theme, sharing and
third-party selections to the result. That is the durable form: the port's own
config files are upstream and are reset by the next update, so the selections
must not rely on the copies in `tyfza1-port/port/configs/` (the tree's copies
are kept in step by hand only for readability).

Alternatively, keep this as your own branch/patch series and rebase on 0.9.5.

## Verify after a build

```sh
# All selected and no samba4 panel:
grep -E 'luci-theme-maofan|luci-app-(unishare|honk|lucky|zmesh)|^CONFIG_PACKAGE_(unishare|honk|lucky|zmeshd|zmesh-ctl)=y' .config
grep -c 'CONFIG_PACKAGE_luci-app-samba4=y' .config   # expect 0
# Image name contains date + model + version, e.g. 20261229-tianyi_tyfza1-0.9.5-beta-...
ls bin/targets/rtl9617c/generic/
```

On the device:

```sh
uci get network.lan.ipaddr                       # 192.168.3.3
uci get system.@system[0].hostname               # TYFZA1
uci get system.@system[0].zonename               # Asia/Singapore
uci get luci.main.mediaurlbase                   # /luci-static/maofan
cat /etc/apk/repositories.d/customfeeds.list     # dllkids a53 feed
# insert an NTFS disk, then:
mount | grep ntfs                                # options include uid=65534,gid=65534,iocharset=utf8
```
