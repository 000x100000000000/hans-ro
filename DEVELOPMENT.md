# 咖啡 RO 本機版開發手冊
**來源與範圍：**官方 0.9.1 build `9742f92f6` 的已保存瀏覽器程式與資產，位置為 `reference/`、`client/`。本機後端是重新實作，不能把規則擷取視為原伺服器的完整等價證明。私人存檔、密碼、token 不納入 Git。
**啟動：**執行 `./Start-Coffee.ps1`，本機網址 `http://127.0.0.1:8787/`。`compose.yaml` 的 `coffee-data` 是資料庫權威來源；不得刪除此 volume。既有 `var/pg` 保留。
**已驗收基線：**隔離帳號註冊、創角、經廣場隊長進副本、結算、登出重登讀檔；`scripts/test-backend.py` 8 個 HTTP／PostgreSQL 案例已通過。使用者的 8 隻角色、14 個 document 已匯入並和原始快照比對。以上為二轉修改前結果。
**未完成與範圍調整：**魔物終結塔曾在戰鬥中因模擬環境繪圖介面中斷；修正未完成驗收。使用者於 2026-12-02 明確要求跳過塔、先接二轉。正式站額外信件／塔歷史／預設配置未擷取；社交、多人工能與隱藏掉率尚無完整等價證據。
## 二轉影響及驗收矩陣
| 玩家入口 | 讀寫鏈與權威 | 不變條件／案例 | 最小驗證 |
|---|---|---|---|
| 登入、重連、讀檔 | `standalone.py` 登入／authenticate → 原生規則 → PostgreSQL account.doc → 原版 client | 既有 promotion 僅轉一次；Base、裝備、一轉天賦、進度不變；保存遷移前資料；舊版本寫入不得還原職業 | 隔離 PostgreSQL 匯入、重入、重登、舊投影拒絕 |
| 城堡轉職結算 | 原版劇情 → `io` → `/save` → 已驗身分的城堡 run → 二轉規則 | 不允許建立二轉新角色、跨職業轉職、偽造轉職；保留原版城堡入口 | 正常結算契約、偽造／越權拒絕 |
| 角色天賦、專精 | 原版 `qG`／`RA`／`Hg` → `/save` → 原版天賦驗證器 → account.doc | 分支、先決條件、技能點與職業合法；一轉天賦保留 | 14 職規則檢查、專精與技能存檔、非法點數拒絕 |
| 副本與結算 | 原版 `hg` → `Is` 戰鬥 → `/save`／`op loot` → account.doc | 二轉技能進入實際 loadout；正常副本可開始、施放、結算、重登 | 代表職業瀏覽器畫面與戰鬥；其餘職業規則／素材檢查 |
**產生鏈：**`scripts/prepare-client.py` 從 `reference/main.js` 產生 `client/build/main-BhDiOjbR.js` 和 `native-engine.mjs`；`scripts/native-api.js` 是後端原生規則橋接。不得只修改產生物。Docker 需重建並 force-recreate web，核對實際載入內容。
**二轉實作：**`scripts/second-jobs.js:localActivateSecond` 將已通關城堡且原本具 promotion 的一轉角色轉為原版 rank 2 職業；既有角色於 `standalone.py:upgrade_second_jobs` 登入／有效 session 讀取時原子轉換。Base 等級、裝備、一轉天賦與進度不變；二轉 Job Lv.1、EXP 0，獨立使用原版 50 級職業點數規則。`localSecondJob` 保留一轉職業等級；`localro.migrations.before_doc` 保存完整轉換前快照，僅位於私人資料庫。
**新角色轉職：**沿用原版普隆德拉城劇情與選職。`Ew` 先保存 promotion，`qw` 依一轉規則完成城堡結算，`io` 才啟用二轉，避免城堡尾端經驗誤計入二轉或顯示負天賦點。`secondJobsValidate` 拒絕沒有本人城堡 run 的職業轉換；`Km` 的城堡門檻使用已轉二轉狀態，避免二轉 Lv.1 被誤鎖。城堡劇情的重訪判定及成就也識別實際二轉職業。
**技能與交易：**原版 `qG`／`RA` 顯示二轉三分支、`Hg` 加點，`hg` 將學會的二轉技能放入副本升級池；需在副本升級卡選取後才加入施放欄。`native-api.js:secondJobsValidate` 檢查職業、點數、專精與前置；原始存檔已存在且未更動的一轉舊前置配置保留。`secondSpecReset` 在單一 PostgreSQL 交易扣除原版 200 卡普拉點數並清空二轉專精／點數，操作 ID 重送不重扣。一轉天賦保留；普通天賦重置沿用原版免費規則。
**實際驗證（2026-12-02）：**`scripts/test-second-jobs.py` 6 個真實 HTTP／隔離 PostgreSQL 案例；`scripts/test-backend.py` 8 個相鄰回歸；`scripts/test-second-job-rules.mjs` 檢查 14 職原生城堡結算、42 個專精 loadout、1,050 個圖示及 84 個技能建構。瀏覽器隔離巫師：登入→火專精→隕石天賦→經隊長進原野→原版重抽後選隕石升級卡→傷害表顯示隕石 4.3k→退出結算→登出→重登讀回天賦與 EXP→付費重置專精扣款 200，原一轉 50 點不變。使用者帳號只驗證遷移與角色列表，未替使用者選專精或消耗物品。
**最小命令：**先 `docker compose cp scripts/test-backend.py web:/app/scripts/test-backend.py`，對 `test-second-jobs.py`、`test-second-job-rules.mjs` 同樣複製，再分別執行 `docker compose exec -T web python scripts/test-second-jobs.py`、`docker compose exec -T web python scripts/test-backend.py`、`docker compose exec -T web node scripts/test-second-job-rules.mjs`。測試帳號皆隔離；`test-backend.py` 使用現有隔離 `coffeeqa1202` 基線，不得換成使用者帳號。版本與產生物 hash 記於私人 `var/second-jobs-verification.json`。
**驗證邊界：**實際瀏覽器戰鬥驗收為巫師；其他二轉職業已做規則、素材及技能建構檢查，尚未逐職業長局施放驗收。城堡已驗原生結算與 HTTP 契約，未重跑整段城堡瀏覽器劇情。塔、多人社交及隱藏掉率等基線限制仍存在。
**漏測與修復：**初版隔離 fixture 沒有原存檔的不合法一轉舊前置，導致整份保存遭拒；已在 `test_01` 的十字軍 fixture 加入原始形態，`test_02` 必須同時保存其他角色後通過。轉職只測手寫結算無法捕捉 `Ew→qw→io` 的 Job 重置時序，已增加 14 職實際原生函式鏈案例。錯誤型別的 run ID 曾觸發資料庫 500，已於查詢前驗證型別／長度，`test_06` 覆蓋拒絕案例。
**回復與觀測：**保留每次遷移前的私有資料庫快照及 Git 修改前版本。回復需停止寫入、檢查遷移後新增進度，再在隔離資料庫演練；不得整批覆蓋玩家新進度。記錄版本、案例、錯誤碼，不記完整存檔與憑證。
## 修改紀錄
- 2026-12-02：保存可玩基線與待驗收事項；依使用者指示暫停塔，開始二轉接通。矩陣是執行規範，尚未接入 CI。
- 2026-12-02：接通原版 14 個二轉職業、專精、技能池與原子重置；保留遷移前資料。共同規範來源為本對話的 AGENTS.md，未修改共用規範，因此無安裝副本同步變更。
