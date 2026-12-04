/* v10.7.99 — ÜRETİM DEPLOY'U YAYIN DİZİNİNİ KİRLİ BIRAKMAMALI
 *
 * KUSUR: prod modda `PUBLISH_DIR` repoda TAKİP EDİLEN `v10-5-14-source/`
 * dizinidir ve deploy her seferinde onu silip yeniden kuruyor
 * (`rm -rf "${PUBLISH_DIR}"` + yeniden doldurma). Fakat betik bu dizini
 * commit etmiyordu; sonuç: her üretim deploy'undan sonra çalışma ağacı KİRLİ
 * kalıyor, repo yayındaki sürümü yansıtmıyor ve sonraki ajan açıklanamayan bir
 * diff buluyor.
 *
 * Geçmişte elle `chore(deploy): sync v10-5-14-source with ...` commit'leriyle
 * kapatılıyordu — yani hatırlamaya bağlıydı. 09.09.2026'da v10.7.99 üretim
 * deploy'unda atlandı ve iz bıraktı (maintainer "kirli bırakma" dedi).
 *
 * KİLİTLENEN SÖZLEŞME:
 *   A) Adım betikte VAR ve YALNIZ prod modunda çalışır
 *   B) YALNIZ ${PUBLISH_DIR} stage edilir — `git add .` / `-A` ile süpürme YOK
 *   C) Değişiklik yoksa commit atılmaz (boş commit üretmez)
 *   D) Commit, GitHub push'tan ÖNCE gelir (yoksa push'a girmez)
 *   E) `--no-verify` kullanılmaz (proje kuralı)
 *   F) TEST modu repoya dokunamaz: PUBLISH_DIR geçici mktemp dizinidir
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const betik = fs.readFileSync(path.resolve(__dirname, '..', 'deploy_all.sh'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

// --- A) ADIM VAR VE YALNIZ PROD ------------------------------------------
const blokEsleme = betik.match(/if \[ "\$\{DEPLOY_TARGET\}" = "prod" \]; then[^]*?\n(?:fi|\s*fi)\n/g) || [];
const senkronBlok = blokEsleme.find(b => /git add -- "\$\{PUBLISH_DIR\}"/.test(b));
ok(Boolean(senkronBlok),
  'yayın dizinini commit eden adım prod koşuluyla sarılmış olmalı');

ok(/git commit -m "chore\(deploy\): sync \$\{PUBLISH_DIR\} with \$\{VERSION\} release"/.test(betik),
  'commit mesajı yayın dizinini ve sürümü taşımalı (geçmiş kayıtlarla aynı biçim)');

// --- B) YALNIZ PUBLISH_DIR STAGE EDILIR ----------------------------------
ok(/git add -- "\$\{PUBLISH_DIR\}"/.test(senkronBlok || ''),
  'stage yalnız ${PUBLISH_DIR} yol sınırıyla yapılmalı');
/* Toplu süpürme, başka ajanların yarım işini veya sırları yanlışlıkla
 * commit'leyebilir; bu betik canlıya çıkarken çalışıyor. */
ok(!/git add\s+(-A|--all|\.)(\s|$)/.test(betik),
  'betik hiçbir yerde `git add .` / `git add -A` kullanmamalı');

// --- C) BOS COMMIT URETMEMELI --------------------------------------------
ok(/git diff --quiet -- "\$\{PUBLISH_DIR\}"/.test(senkronBlok || ''),
  'değişiklik yoksa commit atılmaması için diff kontrolü olmalı');
ok(/git diff --cached --quiet -- "\$\{PUBLISH_DIR\}"/.test(senkronBlok || ''),
  'stage edilmiş değişiklik de kontrol edilmeli');

// --- D) COMMIT, PUSH'TAN ONCE GELMELI ------------------------------------
const commitIdx = betik.indexOf('chore(deploy): sync ${PUBLISH_DIR}');
const pushIdx = betik.indexOf('git push origin master');
ok(commitIdx > -1 && pushIdx > -1, 'hem commit hem push adımı bulunmalı');
ok(commitIdx < pushIdx,
  'yayın dizini commit\'i GitHub push\'undan ÖNCE gelmeli; yoksa push\'a girmez');

// --- E) --no-verify KULLANILMAMALI ---------------------------------------
/* Yorum satırlarında gecmesi serbest; CALISAN komutta olmamali. */
const komutSatirlari = betik.split('\n').filter(l => !l.trim().startsWith('#'));
ok(!komutSatirlari.some(l => /--no-verify/.test(l)),
  'çalışan hiçbir komutta --no-verify olmamalı');

// --- F) TEST MODU REPOYA DOKUNAMAZ ---------------------------------------
ok(/PUBLISH_DIR="\$\(mktemp -d/.test(betik),
  'TEST modunda PUBLISH_DIR geçici mktemp dizini olmalı (repoya dokunmamalı)');
ok(/prod\)\s*PUBLISH_DIR="v10-5-14-source"/.test(betik),
  'prod modunda PUBLISH_DIR takip edilen yayın dizini olmalı');

// --- Fail-closed korumasi hala yerinde mi --------------------------------
/* Bu adim prod yolunda calisiyor; prod yolunun acik onay kapisi kaldirilmis
 * olmamali. */
ok(/GH_PROD_APPROVED:-0\}" != "1"/.test(betik),
  'production için açık onay kapısı (GH_PROD_APPROVED) korunmalı');

console.log(`v10.7.99 deploy yayin dizini senkronu: PASS (${n} assertion)`);
