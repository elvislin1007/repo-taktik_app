# 40K 9 版／HH2.0 → Taktik 轉換公式

程式：`tools/convert40k.py`。先確認數值是 9 版還是 HH2.0，兩者 AP、D、射擊次數都不同。RL 不能自動轉，交給使用者填。

## 射擊武器

- HH2.0 先換 AP：9 版 AP ＝ 5 − HH 的 AP（AP5 和「-」＝ 0）。
- STR ＝ S ＋ AP ＋ 加值：
  - S3 以下 +3；噴射、爆炸、手榴彈 +4
  - S4–5 +4
  - S6–7：D1 或 AP0 +4，其他 +5（死靈仇敵系列一律 +5）
  - S8 以上 +5
- D（9 版）：D3→2；D6→3，S9 以上→4；D3+3、D6+2→5；3D3→6；固定值照寫
- D（HH2.0 沒有 D）：有 9 版同名武器用 9 版的；沒有就照 S：5 以下 1、6–7 2、8 3、9 以上 4；Brutal(X)＝X
- AS：Heavy／Assault／Pistol N → N；Rapid Fire N → N/2N；噴射 D6 → D6；爆炸 → 1 加蓋板；HH 的 Twin-linked → ×2
- 特規：Rapid Fire→速射、Assault→突擊、Heavy→重型、Pistol→手槍、Gets Hot→過熱(2)、Deflagrate→爆燃、Shred→撕碎、Pinning→壓制、Rending(6+)→✶穿甲(2)、Concussive(X)→擊暈(X)、Armourbane (Melta)→熱熔、Armourbane→破甲、Skyfire→防空
- 爆炸蓋板：D3→2”、D6→3”、2D3→4”、D6+2→5”、2D6→6”、3D6→8”；HH 蓋板照原本吋數，5” 攻城砲→6”

## 近戰武器

- STR ＝ S 加值 ＋ AP ＋ 2；x2 用原本 S 當加值（星際戰士 +4）；斧類再 +1；閃電爪再 +2；禁軍不另外加
- 命中 -1 或 Unwieldy → 後攻(1)、AS-1；其他 AS+0
- 鎚、斧、劍的 HH 數值比較低，現有卡片是照 9 版

## 步兵能力值（9 版）

- M ＋1（阿斯塔特）；STR S＋2；FS 7−WS；BS 7−BS；CON T；HP W；WP Ld−3
- DEF T＋4＋(6−Sv)；護盾 DEF T＋4＋(10−特保)，護盾 HP W 的一半進位
- AGI 用 7 版／HH 的 I，PER 同 AGI
- 修正：原鑄 STR＋1、DEF＋1；終結者 STR＋1、DEF＋1、CON＋1；禁軍 M＋2、STR＋1、DEF＋1、護盾 DEF−2；原體 STR＋1、DEF＋2、FS＋2、BS＋1；死靈 STR 戰士 −1、毀滅者＋1，WP−1，毀滅者 DEF＋1；黑暗靈族 M−1、STR−1（DEF 不減）

載具的 M 照 9 版，時速另見設計端的對照表。
