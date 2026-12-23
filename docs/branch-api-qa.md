# RAG Dataset — Branch API (Core e-Mas Gold Mint)

Metadata dataset:

| Atribut      | Nilai                                                                           |
| ------------ | ------------------------------------------------------------------------------- |
| Module       | `branch` (+ endpoint order & distribution yang di-host di controller ini)       |
| Base path    | `/api/v1/mints/branches`                                                        |
| Controller   | `src/main/java/co/id/bankbsi/emas/mint/branch/controller/BranchController.java` |
| Service      | `BranchService`, `OrderService`, `DistributionService`                          |
| Auth         | `@Authenticated` + `@SecurityRequirement(basicAuth, jwtAuth)`                   |
| Format chunk | 1 Q&A = 1 chunk (`id`, `category`, `question`, `answer`, `endpoint`, `source`)  |
| File JSONL   | `docs/rag/branch-api-qa.jsonl` (di-generate dari file ini)                      |

---

## A. Gambaran Umum

### Q01 — Apa base path dan nama resource API untuk modul branch?

**Kategori:** overview
**Endpoint:** `—`
**Jawaban:** Base path modul branch adalah `/api/v1/mints/branches`. Nilainya didefinisikan lewat anotasi `@Path("/api/v1/mints/branches")` pada class `BranchController`, dengan OpenAPI tag `Branch` (deskripsi "Branch API"). Semua endpoint di dalamnya bersifat authenticated karena class dianotasi `@Authenticated` dan `@SecurityRequirement` untuk `basicAuth` serta `jwtAuth`.
**Sumber:** `branch/controller/BranchController.java` (anotasi class)

### Q02 — Endpoint apa saja yang tersedia di BranchController?

**Kategori:** overview
**Endpoint:** `—`
**Jawaban:** Ada 13 endpoint handler: (1) `GET /api/v1/mints/branches` list branch; (2) `GET /api/v1/mints/branches/{branchId}` detail branch; (3) `POST /api/v1/mints/branches/drafts` buat draft; (4) `PUT /api/v1/mints/branches/drafts/{branchId}` update draft; (5) `GET /api/v1/mints/branches/drafts` list draft; (6) `GET /api/v1/mints/branches/drafts/{draftId}` detail draft; (7) `POST /api/v1/mints/branches/drafts/{draftId}/approvals` approve/reject draft; (8) `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders` list request order; (9) `GET .../orders/mint-totals` total berat order; (10) `GET .../orders/exports` export order CSV; (11) `GET /api/v1/mints/branches/{branchId}/distributions` list distribution; (12) `GET .../distributions/mint-totals` total berat distribution; (13) `GET .../distributions/exports` export distribution CSV.
**Sumber:** `BranchController.java` (semua method handler)

### Q03 — Service layer apa yang dipakai oleh BranchController?

**Kategori:** overview
**Endpoint:** `—`
**Jawaban:** Controller meng-inject tiga service: `BranchService` untuk branch dan branch draft, `OrderService` untuk request order per branch+supplier, dan `DistributionService` untuk request distribution per branch. Controller tidak menyimpan business logic; semua logika ada di service dan data diambil lewat repository/entity view.
**Sumber:** `BranchController.java` (field `@Inject`)

### Q04 — Apakah endpoint branch memerlukan autentikasi?

**Kategori:** overview
**Endpoint:** `semua`
**Jawaban:** Ya. `BranchController` dianotasi `@Authenticated`, sehingga request tanpa kredensial valid akan ditolak. Skema keamanan yang didokumentasikan ada dua: `basicAuth` dan `jwtAuth` melalui `@SecurityRequirement` di level class.
**Sumber:** `BranchController.java` (anotasi class)

---

## B. Branch List & Detail

### Q05 — Bagaimana cara mengambil daftar branch?

**Kategori:** branch-list
**Endpoint:** `GET /api/v1/mints/branches`
**Jawaban:** Panggil `GET /api/v1/mints/branches` tanpa path parameter. Query parameter yang didukung: `page` (default 0, minimal 0), `size` (default 10, 1–100), `sort` (default `lastModifiedDate`), `order` (default `desc`), `filter`, dan `q`. Response-nya `RestResponse<ResponseDTO<PageResponseDTO<BranchListItemResponse>>>` dengan message "Branch list fetched successfully".
**Sumber:** `BranchController#getBranchList`, `BranchService#getBranchList`

### Q06 — Berapa nilai default dan batas pagination di endpoint list branch?

**Kategori:** branch-list
**Endpoint:** `GET /api/v1/mints/branches`
**Jawaban:** `page` default `0` dengan `@Min(0)`, `size` default `10` dengan `@Min(1) @Max(100)`. Nilai di luar batas akan gagal validasi. `PageResponseDTO` menghitung `totalPages = ceil(totalElements / size)`, `hasNext = page < totalPages - 1`, dan `hasPrevious = page > 0`.
**Sumber:** `BranchController#getBranchList`, `common/dto/response/PageResponseDTO.java`

### Q07 — Field apa yang dikembalikan pada list branch?

**Kategori:** branch-list
**Endpoint:** `GET /api/v1/mints/branches`
**Jawaban:** `BranchListItemResponse` berisi `id` (UUID), `name`, `code`, `lastModifiedBy`, dan `lastModifiedDate` (format `yyyy-MM-dd'T'HH:mm:ssXXX`). Field `id` tidak bisa dipakai untuk sorting (`@FilterBlaze(sort = false)`).
**Sumber:** `branch/dto/response/BranchListItemResponse.java`, `BranchListResponse.java`

### Q08 — Bagaimana cara memfilter daftar branch berdasarkan kode?

**Kategori:** branch-list
**Endpoint:** `GET /api/v1/mints/branches`
**Jawaban:** Gunakan query `filter` dengan DSL `field:operator:value`. Untuk pencarian sebagian kode: `filter=code:like:ID001`. Contoh lain: `filter=code:like:ID001;name:like:Tangerang` (AND dengan `;`), `filter=code:eq:ID0010002|name:like:Jakarta` (OR dengan `|`), dan grouping `filter=(code:like:ID001|code:like:ID002);name:like:KCP`. Operator yang didukung: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `like`, `nlike`, `in`, `nin`. Operator `like` otomatis membungkus nilai dengan `%value%`, dan `in`/`nin` menerima nilai dipisah koma.
**Sumber:** `common/filter/pagination/FilterParser.java`, `FilterBlazeCriteria.java`, `FilterValueConverter.java`

### Q09 — Apa fungsi parameter q pada endpoint list?

**Kategori:** branch-list
**Endpoint:** `GET /api/v1/mints/branches`
**Jawaban:** `q` adalah global search. Nilainya diubah menjadi pola `%q%` lalu di-OR-kan ke semua field yang ditandai `search = true`. Untuk list branch field tersebut adalah `name` dan `code`. Jika tidak ada field searchable, `q` diabaikan. `q` berbeda dari `filter` karena tidak menyebut nama field dan hanya mendukung pencarian substring.
**Sumber:** `FilterBlazeCriteria#applySearch`, `BranchListResponse.java`

### Q10 — Bagaimana cara mengambil detail satu branch?

**Kategori:** branch-detail
**Endpoint:** `GET /api/v1/mints/branches/{branchId}`
**Jawaban:** Panggil `GET /api/v1/mints/branches/{branchId}` dengan `branchId` bertipe UUID. Response `BranchDetailItemResponse` berisi `id`, `name`, `code`, `createdBy`, `createdDate`, `lastModifiedBy`, `lastModifiedDate` dengan message "Branch detail fetched successfully". Jika tidak ditemukan, service melempar `ResourceNotFoundException("Branch not found")` yang dipetakan menjadi HTTP 404.
**Sumber:** `BranchController#getBranchDetail`, `BranchService#getBranchDetail`

### Q11 — Apakah list dan detail branch di-cache?

**Kategori:** branch-list
**Endpoint:** `GET /api/v1/mints/branches`, `GET /api/v1/mints/branches/{branchId}`
**Jawaban:** Ya. `BranchService#getCachedBranchList` memakai `@CacheResult(cacheName = "mint-branch-list")` dan `getCachedBranchDetail` memakai `@CacheResult(cacheName = "mint-branch-detail")`. Karena anotasi cache tidak aktif pada self-invocation, service meng-inject dirinya sendiri (`BranchService self`) dan memanggil method cache lewat `self`. Cache dihapus lewat `invalidateBranchCaches()` yang memakai `@CacheInvalidateAll` untuk kedua cache, sekaligus memanggil `channelRequestCache.invalidateCatalog()` dan `atgmsBackOfficeService.invalidateAtgmCaches()`.
**Sumber:** `BranchService.java`

### Q12 — Apa bentuk envelope response standar API ini?

**Kategori:** cross-cutting
**Endpoint:** `semua`
**Jawaban:** Semua endpoint mengembalikan `ResponseDTO<T>` dengan field `success` (boolean), `message` (String), `data` (T), dan `error` (`ErrorDetailsDTO`). Sukses dibuat lewat `ResponseDTO.success(message, data)` sehingga `error` bernilai null. `ErrorDetailsDTO` berisi `code`, `message`, `details`, `timestamp`, dan `path`.
**Sumber:** `common/dto/response/ResponseDTO.java`, `ErrorDetailsDTO.java`

### Q13 — Bagaimana struktur data pagination yang dikembalikan?

**Kategori:** cross-cutting
**Endpoint:** `semua endpoint list`
**Jawaban:** `PageResponseDTO<T>` berisi `content` (List<T>), `totalElements` (long), `totalPages` (int), `page` (int), `size` (int), `hasNext` (boolean), dan `hasPrevious` (boolean). Objek ini berada di dalam field `data` pada `ResponseDTO`, jadi path aksesnya `data.content`, `data.totalElements`, dan seterusnya.
**Sumber:** `common/dto/response/PageResponseDTO.java`

---

## C. Branch Draft — Create & Update

### Q14 — Bagaimana cara membuat branch baru di aplikasi ini?

**Kategori:** branch-draft
**Endpoint:** `POST /api/v1/mints/branches/drafts`
**Jawaban:** Branch tidak dibuat langsung. Langkahnya: kirim `POST /api/v1/mints/branches/drafts` dengan body `CreateBranchDraftRequest` (`name`, `code`), lalu approve draft tersebut lewat `POST /api/v1/mints/branches/drafts/{draftId}/approvals` dengan `action = APPROVE`. Branch baru benar-benar dibuat pada saat approval, bukan saat draft dibuat. Tidak ada endpoint `POST /api/v1/mints/branches`.
**Sumber:** `BranchController#createBranchDraft`, `BranchService#createBranchDraft`, `#approveBranchDraft`

### Q15 — Apa isi body dan aturan validasi saat membuat branch draft?

**Kategori:** branch-draft
**Endpoint:** `POST /api/v1/mints/branches/drafts`
**Jawaban:** Body `CreateBranchDraftRequest` hanya punya dua field: `name` dan `code`. Aturannya: `name` wajib (`@NotBlank`), maksimal 50 karakter, dan hanya boleh huruf, angka, serta spasi (`^[a-zA-Z0-9\s]+$`); `code` wajib, maksimal 25 karakter, dan hanya huruf serta angka (`^[a-zA-Z0-9]+$`). Contoh: `{"name":"KCP Tangerang Jatiuwung","code":"ID0010001"}`.
**Sumber:** `branch/dto/request/CreateBranchDraftRequest.java`

### Q16 — Apa response dari pembuatan branch draft?

**Kategori:** branch-draft
**Endpoint:** `POST /api/v1/mints/branches/drafts`
**Jawaban:** `BranchDraftSubmittedResponse` berisi `id` (UUID draft), `draftNo`, `status`, `action`, `submittedBy`, dan `submittedDate`. Draft baru selalu berstatus `PENDING_CHECK_APPROVAL` dengan action `CREATE`. Message response "Branch draft created successfully".
**Sumber:** `BranchController#createBranchDraft`, `BranchService#createBranchDraft`

### Q17 — Bagaimana format nomor draft branch?

**Kategori:** branch-draft
**Endpoint:** `POST /api/v1/mints/branches/drafts`
**Jawaban:** Nomor draft dibuat oleh `BusinessNumberGenerator` dengan tipe `BusinessNumberType.BRANCH_DRAFT`, yang dikonfigurasi dengan prefix `BRD` dan panjang 50. Contoh nilai yang muncul di dokumentasi DTO adalah `BRD1207260001`. Nomor ini di-generate setiap kali draft dibuat, termasuk saat update draft.
**Sumber:** `common/enums/BusinessNumberType.java`, `BranchService#createBranchDraft`

### Q18 — Apa yang terjadi jika kode branch sudah dipakai saat create draft?

**Kategori:** branch-draft
**Endpoint:** `POST /api/v1/mints/branches/drafts`
**Jawaban:** Service mengecek tabel `BRANCH` (bukan tabel draft) dengan `code` yang sama. Jika sudah ada, request ditolak dengan `BadRequestException("Branch already exists")` yang menjadi HTTP 400. Artinya draft yang masih pending tidak menghalangi pembuatan draft lain dengan kode sama.
**Sumber:** `BranchService#createBranchDraft`

### Q19 — Bagaimana cara mengubah data branch yang sudah ada?

**Kategori:** branch-draft
**Endpoint:** `PUT /api/v1/mints/branches/drafts/{branchId}`
**Jawaban:** Kirim `PUT /api/v1/mints/branches/drafts/{branchId}` dengan body `CreateBranchDraftRequest` (`name`, `code`). Service memvalidasi branch harus ada (404 "Branch not found") dan `code` harus unik selain branch itu sendiri (400 "Branch with code ... already exists"), lalu membuat draft baru dengan action `UPDATE` dan status `PENDING_CHECK_APPROVAL`. Perubahan pada tabel `BRANCH` baru terjadi setelah draft di-approve.
**Sumber:** `BranchController#updateBranchDraft`, `BranchService#updateBranchDraft`

### Q20 — Kenapa path param pada update draft bernama branchId, bukan draftId?

**Kategori:** branch-draft
**Endpoint:** `PUT /api/v1/mints/branches/drafts/{branchId}`
**Jawaban:** Karena endpoint ini menerima id branch yang akan diubah, bukan id draft. Service memakai nilai tersebut untuk mengisi field `branchId` pada draft baru dan untuk validasi keunikan kode dengan pengecualian `id != branchId`. Id draft hasil pembuatan baru tersedia pada field `id` di response `BranchDraftSubmittedResponse`.
**Sumber:** `BranchService#updateBranchDraft`, `BranchController#updateBranchDraft`

### Q21 — Field audit apa yang diisi otomatis saat membuat atau mengubah draft?

**Kategori:** branch-draft
**Endpoint:** `POST /api/v1/mints/branches/drafts`, `PUT /api/v1/mints/branches/drafts/{branchId}`
**Jawaban:** `submittedBy` diambil dari `UserAuditor.getCurrentUser()` dan `submittedDate` diisi `OffsetDateTime.now()`. Field approval (`approvedBy`, `approvedDate`, `rejectedBy`, `rejectedDate`) masih null sampai endpoint approvals dipanggil. Body request tidak boleh mengirim field audit tersebut.
**Sumber:** `BranchService#createBranchDraft`, `#updateBranchDraft`

---

## D. Branch Draft — List & Detail

### Q22 — Bagaimana cara melihat daftar branch draft?

**Kategori:** branch-draft
**Endpoint:** `GET /api/v1/mints/branches/drafts`
**Jawaban:** Panggil `GET /api/v1/mints/branches/drafts`. Query param sama seperti list branch: `page` (default 0), `size` (default 10, maks 100), `sort` (default `submittedDate`), `order` (default `desc`), `filter`, `q`. Response berisi `PageResponseDTO<BranchDraftListResponse>` dengan message "Branch drafts fetched successfully".
**Sumber:** `BranchController#getBranchDraftList`

### Q23 — Field apa saja yang ada di list branch draft?

**Kategori:** branch-draft
**Endpoint:** `GET /api/v1/mints/branches/drafts`
**Jawaban:** `id`, `draftNo`, `name`, `code`, `status`, `action`, `submittedBy`, `submittedDate`, `approvedBy`, `approvedDate`, `rejectedBy`, `rejectedDate`. Field yang bisa dipakai untuk `q` (search) adalah `draftNo`, `name`, dan `code`. `id` tidak bisa dipakai untuk sorting.
**Sumber:** `branch/dto/response/BranchDraftListResponse.java`

### Q24 — Bagaimana cara memfilter draft berdasarkan status?

**Kategori:** branch-draft
**Endpoint:** `GET /api/v1/mints/branches/drafts`
**Jawaban:** Gunakan `filter=status:eq:PENDING_CHECK_APPROVAL`. Untuk beberapa status sekaligus: `filter=status:in:PENDING_CHECK_APPROVAL,APPROVED`. Filter juga bisa dikombinasikan dengan action, misalnya `filter=status:eq:PENDING_CHECK_APPROVAL;action:eq:UPDATE`. Nilai enum harus ditulis sama persis dengan nama enum.
**Sumber:** `BranchDraftListResponse.java`, `FilterBlazeCriteria.java`

### Q25 — Apa saja status dan action pada branch draft?

**Kategori:** branch-draft
**Endpoint:** `—`
**Jawaban:** Status draft (`BranchDraftStatus`): `PENDING_CHECK_APPROVAL`, `APPROVED`, `REJECTED`. Action draft (`BranchDraftAction`): `CREATE` untuk pengajuan branch baru, `UPDATE` untuk pengajuan perubahan branch yang sudah ada. Keduanya disimpan sebagai string di database (`@Enumerated(EnumType.STRING)`).
**Sumber:** `branch/enums/BranchDraftStatus.java`, `BranchDraftAction.java`

### Q26 — Bagaimana cara mengambil detail satu branch draft?

**Kategori:** branch-draft
**Endpoint:** `GET /api/v1/mints/branches/drafts/{draftId}`
**Jawaban:** Panggil `GET /api/v1/mints/branches/drafts/{draftId}` dengan UUID draft. Response `BranchDraftDetailResponse` berisi field yang sama dengan list ditambah `notes` (catatan approval/rejection). Jika draft tidak ada, muncul `ResourceNotFoundException("Branch draft not found")` atau HTTP 404. Message sukses: "Branch draft detail fetched successfully".
**Sumber:** `BranchController#getBranchDraftDetail`, `BranchDraftDetailResponse.java`

### Q27 — Apakah list branch draft di-cache seperti list branch?

**Kategori:** branch-draft
**Endpoint:** `GET /api/v1/mints/branches/drafts`
**Jawaban:** Tidak. `BranchService#getBranchDraftList` langsung memanggil `branchDraftRepository.findAllWithFilter(...)` tanpa anotasi `@CacheResult`. Cache hanya diterapkan pada list branch dan detail branch (`mint-branch-list`, `mint-branch-detail`).
**Sumber:** `BranchService#getBranchDraftList`

---

## E. Branch Draft — Approval

### Q28 — Bagaimana cara approve atau reject branch draft?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** Kirim `POST /api/v1/mints/branches/drafts/{draftId}/approvals` dengan body `HandleBranchDraftRequest`: `action` (`APPROVE` atau `REJECT`, wajib) dan `notes` (opsional, maksimal 100 karakter). Contoh: `{"action":"APPROVE","notes":"OK"}`. Response `BranchApprovalResponse` dengan message "Branch draft approved successfully".
**Sumber:** `BranchController#approveBranchDraft`, `HandleBranchDraftRequest.java`

### Q29 — Apa yang terjadi saat draft dengan action CREATE di-approve?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** Status draft menjadi `APPROVED`, `approvedBy` diisi user saat ini dan `approvedDate` diisi waktu sekarang. Lalu branch baru dibuat dari `name` dan `code` draft, `mintFee` default dibuat untuk setiap kombinasi supplier aktif × denom aktif dengan `mintingFee = 0`, `deliveryFee = 0`, dan `enabled = true`, kemudian `branchId` pada draft di-link ke branch hasil pembuatan. Terakhir cache branch di-invalidate.
**Sumber:** `BranchService#approveBranchDraft`, `#createBranch`, `#createMintFee`

### Q30 — Apa yang terjadi saat draft dengan action UPDATE di-approve?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** Status draft menjadi `APPROVED` dengan `approvedBy`/`approvedDate`, lalu data branch yang ditunjuk `branchId` di-update: `name` dan `code` diambil dari draft. Service memvalidasi dulu bahwa `code` belum dipakai branch lain (`id != branchId`), jika bentrok muncul `BadRequestException`. Mint fee tidak dibuat ulang pada action UPDATE.
**Sumber:** `BranchService#approveBranchDraft`, `#updateBranch`

### Q31 — Apa yang terjadi saat branch draft di-reject?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** Status draft menjadi `REJECTED`, `rejectedBy` diisi user saat ini, `rejectedDate` diisi waktu sekarang, dan `notes` dari request disimpan. Tidak ada perubahan pada tabel `BRANCH` dan cache branch tidak di-invalidate. Field `approvedBy`/`approvedDate` tetap null.
**Sumber:** `BranchService#handleBranchDraft`, `#rejectBranchDraft`

### Q32 — Apakah notes pada approval disimpan untuk kedua aksi?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** Ya. `notes` di-set ke entity draft sebelum `switch (action)`, sehingga tersimpan baik untuk `APPROVE` maupun `REJECT`. Nilainya bisa dibaca kembali lewat `notes` pada `GET /api/v1/mints/branches/drafts/{draftId}`.
**Sumber:** `BranchService#handleBranchDraft`

### Q33 — Apa isi response approval?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** `BranchApprovalResponse` berisi `id`, `draftNo`, `status`, `approvedBy`, `approvedDate`, `rejectedBy`, dan `rejectedDate`. Perhatikan bahwa response ini tidak memuat `notes`; untuk melihat catatan gunakan endpoint detail draft.
**Sumber:** `branch/dto/response/BranchApprovalResponse.java`

### Q34 — Apakah endpoint approval memvalidasi status draft saat ini?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** Tidak ada guard eksplisit terhadap status sebelumnya. Service hanya mencari draft berdasarkan `id`, lalu langsung memproses action. Akibatnya draft yang sudah `APPROVED` atau `REJECTED` masih bisa dipanggil ulang. Untuk action `CREATE`, approve kedua akan gagal dengan HTTP 400 "Branch with code ... already exists" karena branch sudah terbentuk; untuk `UPDATE` approve ulang akan menimpa data branch dengan nilai draft yang sama.
**Sumber:** `BranchService#handleBranchDraft`, `#createBranch`

### Q35 — Error apa yang muncul jika action pada body tidak valid?

**Kategori:** branch-approval
**Endpoint:** `POST /api/v1/mints/branches/drafts/{draftId}/approvals`
**Jawaban:** `action` wajib diisi (`@NotNull`). Jika nilainya bukan `APPROVE` atau `REJECT`, `switch` masuk ke cabang `default` dan melempar `BadRequestException("Invalid action")` (HTTP 400). Jika `notes` lebih dari 100 karakter, validasi bean gagal sebelum service dipanggil.
**Sumber:** `HandleBranchDraftRequest.java`, `BranchService#handleBranchDraft`

---

## F. Request Order per Branch & Supplier

### Q36 — Bagaimana cara mengambil daftar request order untuk satu branch dan supplier?

**Kategori:** order
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders`
**Jawaban:** Panggil `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders`. Query param: `page` (default 0), `size` (default 10, maks 100), `sort` (default `requestedDate`), `order` (default `desc`), `filter`, `q`. Response `PageResponseDTO<RequestOrderListResponse>` dengan message "Request orders fetched successfully".
**Sumber:** `BranchController#getRequestOrdersByBranchAndSupplier`

### Q37 — Apa yang divalidasi sebelum list request order diambil?

**Kategori:** order
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders`
**Jawaban:** `OrderService` memanggil `validateBranchExists(branchId)` dan `validateSupplierExists(supplierId)`. Jika salah satu tidak ada, muncul `ResourceNotFoundException` yang dipetakan menjadi HTTP 404 sebelum query dijalankan.
**Sumber:** `OrderService#getRequestOrdersByBranchAndSupplier`

### Q38 — Field apa yang dikembalikan pada list request order?

**Kategori:** order
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders`
**Jawaban:** `RequestOrderListResponse` berisi `id`, `customerName`, `reservationNo`, `requestedDate`, `supplierName`, `denom`, `quantity`, `totalWeightGrams`, `branchName`, `mintFee`, `transactionNo`, plus `offsetDays` dan `offsetDaysWarning` yang dihitung otomatis. `denom`, `totalWeightGrams`, dan `mintFee` diserialisasi sebagai string lewat `ToStringSerializer`.
**Sumber:** `order/dto/response/RequestOrderListResponse.java`

### Q39 — Apa itu offsetDays dan offsetDaysWarning pada list order/distribution?

**Kategori:** cross-cutting
**Endpoint:** `GET .../orders`, `GET .../distributions`
**Jawaban:** Keduanya adalah default method pada interface `RequestOffsetDaysView`. `offsetDays` = selisih hari antara `requestedDate` dan waktu sekarang (`ChronoUnit.DAYS.between`), bernilai null jika `requestedDate` null. `offsetDaysWarning` dihitung dari `OffsetDaysWarningHelper.resolveWarning(offsetDays)`. Keduanya tidak disimpan di database.
**Sumber:** `common/dto/response/RequestOffsetDaysView.java`

### Q40 — Bagaimana cara memfilter request order berdasarkan nomor reservasi?

**Kategori:** order
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders`
**Jawaban:** Gunakan `filter=reservationNo:like:C07E`. Field yang bisa difilter pada `RequestOrderListResponse` adalah `customerName`, `reservationNo`, `requestedDate`, `supplierName`, `denom`, `quantity`, `totalWeightGrams`, `branchName`, `mintFee`, dan `transactionNo`. Untuk `q` (search), field-nya `customerName`, `reservationNo`, `supplierName`, `branchName`, dan `transactionNo`.
**Sumber:** `RequestOrderListResponse.java`, `FilterBlazeCriteria.java`

### Q41 — Bagaimana cara mendapatkan total berat order (mint totals) per branch dan supplier?

**Kategori:** order
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders/mint-totals`
**Jawaban:** Panggil `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders/mint-totals` tanpa query param. Response `InquiryOrderResponse` berisi satu field `totalWeightGrams` (BigDecimal, diserialisasi sebagai string). Nilainya adalah penjumlahan `totalWeightGrams` dari `MintRequest` untuk branch+supplier tersebut dengan status `REQUESTED`. Branch dan supplier tetap divalidasi (404 jika tidak ada).
**Sumber:** `OrderService#getMintTotalsByBranchAndSupplier`

### Q42 — Bagaimana cara export request order ke file?

**Kategori:** order-export
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders/exports`
**Jawaban:** Panggil endpoint `.../orders/exports` dengan query `filter` (opsional) dan `format` (default `CSV`). Response bukan `ResponseDTO`, melainkan stream file dengan content type `text/csv` dan header `Content-Disposition: attachment; filename="mint-requests-branch-supplier-<tanggal>.csv"` di mana tanggal adalah `LocalDate.now()`. Data diurutkan `requestedDate desc`.
**Sumber:** `BranchController#exportRequestOrdersByBranchAndSupplier`, `OrderService#exportRequestOrdersByBranchAndSupplierToCsv`

### Q43 — Apa batasan dan error pada export request order?

**Kategori:** order-export
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders/exports`
**Jawaban:** Hanya format `CSV` yang didukung; format lain menghasilkan `BadRequestException("Unsupported export format: ...")` (HTTP 400). Jumlah baris dibatasi `app.csv.export.size` (nilai di `application.properties` = 10000); jika `totalElements` melebihi batas, muncul 400 "Total elements exceeds the maximum export size: 10000". Branch dan supplier juga divalidasi lebih dulu.
**Sumber:** `OrderService#exportRequestOrdersByBranchAndSupplierToCsv`, `application.properties` (`app.csv.export.size=10000`)

---

## G. Request Distribution per Branch

### Q44 — Bagaimana cara mengambil daftar request distribution untuk satu branch?

**Kategori:** distribution
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/distributions`
**Jawaban:** Panggil `GET /api/v1/mints/branches/{branchId}/distributions`. Query param: `page` (default 0), `size` (default 10, maks 100), `sort` (default `requestedDate`), `order` (default `desc`), `filter`, `q`. Response `PageResponseDTO<RequestDistributionListResponse>` dengan message "Request distributions fetched successfully". Berbeda dari endpoint order, di sini tidak ada `supplierId` karena cakupannya per branch.
**Sumber:** `BranchController#getRequestDistributionsByBranch`

### Q45 — Apa beda field list distribution dengan list order?

**Kategori:** distribution
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/distributions`
**Jawaban:** `RequestDistributionListResponse` berisi `id`, `orderNo`, `customerName`, `reservationNo`, `requestedDate`, `supplierName`, `denom`, `quantity`, `totalWeightGrams`, `branchName`, `mintFee`, `offsetDays`, `offsetDaysWarning`. Perbedaannya: ada `orderNo` (dari `order.orderNo`) dan tidak ada `transactionNo`.
**Sumber:** `distribution/dto/response/RequestDistributionListResponse.java`

### Q46 — Bagaimana cara mendapatkan total berat distribution per branch?

**Kategori:** distribution
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/distributions/mint-totals`
**Jawaban:** Panggil `GET /api/v1/mints/branches/{branchId}/distributions/mint-totals`. Response `InquiryDistributionResponse` berisi `totalWeightGrams`, yaitu penjumlahan `totalWeightGrams` dari `MintRequest` untuk branch tersebut dengan status `ORDERED`. Jika branch tidak ada, muncul 404 "Branch <id> not found".
**Sumber:** `DistributionService#getMintTotalsByBranch`

### Q47 — Kenapa mint totals distribution bisa bernilai 0?

**Kategori:** distribution
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/distributions/mint-totals`
**Jawaban:** Jika branch terdaftar sebagai branch terintegrasi IMS (`imsFulfillmentVaults.lookupBranchForDistribution(branch)` menghasilkan `ImsBranchVaultLookup.Integrated`), service langsung mengembalikan `InquiryDistributionResponse(BigDecimal.ZERO)` tanpa query. Alasannya, distribusi untuk branch tersebut dilakukan di sistem IMS, bukan secara manual di aplikasi Mint.
**Sumber:** `DistributionService#getMintTotalsByBranch`

### Q48 — Bagaimana cara export request distribution ke file?

**Kategori:** distribution-export
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/distributions/exports`
**Jawaban:** Panggil `GET /api/v1/mints/branches/{branchId}/distributions/exports?format=CSV&filter=...`. Response berupa stream `text/csv` dengan header `Content-Disposition: attachment; filename="distributions-branch-<tanggal>.csv"`. Hanya `CSV` yang didukung, batas baris mengikuti `app.csv.export.size` (10000), dan data diurutkan `requestedDate desc`.
**Sumber:** `BranchController#exportRequestDistributionsByBranch`, `DistributionService#exportRequestDistributionsByBranchToCsv`

### Q49 — Apa yang dikembalikan export distribution untuk branch yang terintegrasi IMS?

**Kategori:** distribution-export
**Endpoint:** `GET /api/v1/mints/branches/{branchId}/distributions/exports`
**Jawaban:** Tetap mengembalikan file CSV, tetapi isinya kosong (hanya header) karena service mengembalikan list kosong ketika branch terdeteksi sebagai `ImsBranchVaultLookup.Integrated`. Branch tetap divalidasi lebih dulu, jadi branch yang tidak ada menghasilkan 404.
**Sumber:** `DistributionService#exportRequestDistributionsByBranchToCsv`

---

## H. Cross-Cutting & Navigasi API

### Q50 — Bagaimana aturan lengkap DSL parameter filter?

**Kategori:** cross-cutting
**Endpoint:** `semua endpoint list`
**Jawaban:** Format kondisi adalah `field:operator:value`, nilai boleh mengandung `:` karena hanya dua titik dua pertama yang dijadikan pemisah. Gabungan AND memakai `;`, OR memakai `|`, dan pengelompokan memakai tanda kurung `(...)`. Operator yang didukung: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `like`, `nlike`, `in`, `nin`. `like`/`nlike` membungkus nilai dengan `%...%` dan tidak memakai escape; `in`/`nin` memecah nilai berdasarkan koma. Field yang tidak dikenal atau operator yang tidak diizinkan akan menghasilkan error validasi filter.
**Sumber:** `FilterParser.java`, `FilterBlazeCriteria.java`, `FilterValueConverter.java`

### Q51 — Bagaimana cara sorting dan apa nilai default order?

**Kategori:** cross-cutting
**Endpoint:** `semua endpoint list`
**Jawaban:** Gunakan `sort=<namaField>` dan `order=asc|desc`. Pengecekan `order` case-insensitive: hanya `asc` yang menghasilkan ascending, nilai lain diperlakukan descending. Default per endpoint: list branch `lastModifiedDate desc`, list draft `submittedDate desc`, list order `requestedDate desc`, list distribution `requestedDate desc`. Field dengan `@FilterBlaze(sort = false)` seperti `id` tidak boleh dipakai untuk sorting.
**Sumber:** `FilterBlazeCriteria#applySort`, anotasi `@DefaultValue` pada controller

### Q52 — Bagaimana contoh request lengkap mengambil halaman kedua list branch?

**Kategori:** cross-cutting
**Endpoint:** `GET /api/v1/mints/branches`
**Jawaban:** Contoh: `GET /api/v1/mints/branches?page=1&size=10&sort=name&order=asc&filter=code:like:ID00&q=jakarta`. Artinya ambil halaman kedua (index 1), 10 data per halaman, urut nama ascending, hanya branch yang kode-nya mengandung `ID00`, dan global search `jakarta` pada `name`/`code`. Hasilnya ada di `data.content`.
**Sumber:** `BranchController#getBranchList`, `FilterBlazeCriteria.java`

### Q53 — Kalau ingin membuat branch baru, endpoint mana yang harus dipanggil dan berapa kali?

**Kategori:** overview
**Endpoint:** `POST /drafts` lalu `POST /drafts/{draftId}/approvals`
**Jawaban:** Dua panggilan. Pertama `POST /api/v1/mints/branches/drafts` untuk membuat draft (status `PENDING_CHECK_APPROVAL`), lalu `POST /api/v1/mints/branches/drafts/{draftId}/approvals` dengan `{"action":"APPROVE"}`. Branch dan mint fee default baru terbentuk pada panggilan kedua. Untuk mengubah branch yang sudah ada, polanya sama tetapi memakai `PUT /drafts/{branchId}` untuk membuat draft action `UPDATE`.
**Sumber:** `BranchService.java`

### Q54 — Endpoint mana yang dipakai untuk menampilkan tab Order dan Distribution di halaman detail branch?

**Kategori:** overview
**Endpoint:** `GET /{branchId}/suppliers/{supplierId}/orders`, `GET /{branchId}/distributions`
**Jawaban:** Tab order memakai `GET /api/v1/mints/branches/{branchId}/suppliers/{supplierId}/orders` beserta `.../orders/mint-totals` untuk ringkasan berat dan `.../orders/exports` untuk unduh CSV. Tab distribution memakai `GET /api/v1/mints/branches/{branchId}/distributions` beserta `.../distributions/mint-totals` dan `.../distributions/exports`. Karena itu endpoint order dan distribution ikut di-host di `BranchController`.
**Sumber:** `BranchController.java`

### Q55 — Bagaimana cara menambah endpoint baru di modul branch sesuai konvensi proyek?

**Kategori:** cross-cutting
**Endpoint:** `—`
**Jawaban:** Tambahkan method di `BranchController` dengan `@GET/@POST/@PUT` + `@Path`, anotasi `@Operation(summary = ...)`, dan return `RestResponse<ResponseDTO<T>>` (atau `Response` untuk file). Untuk endpoint list, gunakan query param `page`, `size`, `sort`, `order`, `filter`, `q` dengan `@DefaultValue` dan batas `@Min/@Max` seperti endpoint yang ada. Business logic ditaruh di service (`BranchService` atau service modul terkait), DTO memakai record dengan `@Schema(examples = {...})`, dan entity view memakai `@FilterBlaze` untuk field yang boleh difilter/di-search.
**Sumber:** `BranchController.java`, `AGENTS.md`

---

## Catatan untuk Pipeline RAG

1. **Chunking**: satu Q&A = satu chunk. Jangan gabungkan dua endpoint dalam satu chunk agar retrieval presisi.
2. **Metadata wajib** untuk filtering saat retrieval: `module`, `category`, `method`, `path`.
3. **Normalisasi pertanyaan**: sertakan varian kata ("daftar/list", "buat/create", "unduh/export", "total/aggregate") di field `question` pada versi JSONL bila perlu.
4. **Grounding**: jawaban selalu menyebut nama endpoint, nama DTO, dan nama file sumber supaya bisa diverifikasi ulang.
5. **Regenerasi**: jika controller berubah, perbarui file ini lalu jalankan ulang generator JSONL.
