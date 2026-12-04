#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Sürüm SABİT YAZILMAZ; 8 kanonik noktadan okunur.
source scripts/surum-lib.sh
GH_SURUM="$(surum_title index.html | sed 's/^v//')"
echo "çekirdek zincir hedef sürüm: v${GH_SURUM}"

# v10.7.70'e kadar biriken bütün deterministik çekirdek ve gözlem
# invariantlarını tek kanonik tabandan devral.
bash tests/run-v10.7.70-core.sh

# --- v10.7.71 sözleşmeleri ---
#
# Bu testler Codex turunda yazılmıştı fakat hiçbir kapıya bağlanmamıştı;
# yani yeşil görünüyor ama koşmuyorlardı. Buraya bağlandılar.
node tests/cloud-numeric-band-v10.7.71.test.cjs
# v10.7.66 guarded satellite blending restorasyon kilidi (03.09.2026).
node tests/cloud-legacy-blend-restore.test.cjs
node tests/precip-evidence-hierarchy-v10.7.71.test.cjs
node tests/hero-evidence-hierarchy-v10.7.71.test.cjs
node tests/h40b-h63-validity-time-v10.7.71.test.cjs
node tests/caldiran-contract-v10.7.71.test.cjs
node tests/caldiran-spatial-semantics-v10.7.71.test.cjs

# Mobilde GPS/reverse-geocode gecikirken kullanici manuel aramaya gecerse
# en yeni acik kullanici niyetinin kazanmasini tarayicida deterministik kilitler.
# GEO/MANUAL sirasi, iki GEO, iki manuel arama, timeout, OFF ve arka plan retry
# ayni generation/token sozlesmesini kullanir.
node tests/location-intent-race-v10.7.71.test.cjs

# Phase 3B1: settlement ledger, terminal-state semantics and late-render guard.
node tests/source-settlement-v10.7.71.test.cjs

# Kaynak önceliği: router seviye sırası + DWD RADOLAN A-seviye kapsaması.
# Dortmund/Doğruyol kök nedeni buydu — RainViewer karar motorundan çıkınca
# Avrupa'da A seviyesi kanıt kalmamıştı. Bu kapı boşluğun geri açılmasını
# engeller ve Türkiye'nin hâlâ yalnız B seviyesinde olduğunu açıkça kilitler.
node tests/kaynak-onceligi-v10.7.71.test.cjs

# --- v10.7.71 STABİLİZASYON MÜHRÜ ---
#
# Gözlem sözleşmeleri: Çayeli (B-level WET) + Erzurum (B-level NEARBY_WET) + thunder.
# Türkiye B-seviye semantiğinin iki sınır vakası birlikte kilitli.
# Deterministik (ağ/tarayıcı yok), motoru doğrudan çağırır.
node tests/gozlem-sozlesmeleri-v10.7.71.test.cjs

# Cross-layer tutarlılık: motorun SAGLAYICILAR matrisi ile index.html sunum
# kayıtları arasında PARİTE şartı + fixture bazlı katman semantiği.
#
# NEDEN ZORUNLU: Dortmund saha vakasında DWD motora eklenmiş, sunum kayıtlarına
# eklenmemişti. Bütün deterministik kapılar yeşilken hero "DWD RADOLAN 1.4 mm/sa",
# kart "Yağış kaynağı bulunamadı", harita "gözlem yok" diyordu. Bu kapı yeni bir
# kaynak eklenip sunum unutulduğunda commit'i düşürür.
node tests/observation-ui-consistency-v10.7.71.test.cjs

echo "v${GH_SURUM} deterministic core + evidence hierarchy + source priority + stabilite: PASS"

# NOT — ağ/tarayıcı bağımlı kapılar bilinçli olarak BU ZİNCİRE BAĞLANMADI;
# sağlayıcı kotası veya ağ dalgalanması deterministik kapıyı düşürmemelidir.
# Ayrı çalıştırılırlar:
#   node tests/harness-cleanup-v10.7.71.test.cjs      (profil/process sızıntısı)
#   node tests/field-precip-evidence-v10.7.71.cjs     (saha kanıt turu)
#   bash tests/run-deploy-kapisi.sh                   (altın vaka)
