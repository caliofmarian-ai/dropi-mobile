# DROPi — Current Canonical Operational State

> **STATUS: CANONIC CURRENT CHECKPOINT**
> Updated: 2026-12-29
> Repository: `caliofmarian-ai/dropi-mobile`
>
> This file is the compact current operational checkpoint. It does not erase historical handover material. When an older handover/status note conflicts with current repository state, current `main`, active canon and this checkpoint take precedence for continuation until the historical handover is compacted/reconciled.

The current [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52492163820/artifacts/18132983551) embeds `4f27074beaec55037b0a980c21049c85bae5baa3` and includes [#1019](https://github.com/caliofmarian-ai/dropi-mobile/pull/1019) with the Community Offer and Marketplace server changes in #1015–#1018. The archive is retained through `2027-01-05T09:46:29Z`. Archive SHA-256 `266f0e064e3112d57628459664635ce06732e4477fd8b919b014230d658e242d`. APK SHA-256 `590353515caae1894842d8fd886fb19fd384ba056c3670a5b078971f170de07d`. [Build](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52492163820) and the [exact APK emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52494264158) confirm APK v2 signing with the Android Debug test certificate, installation, built-in revision, signed-out entry and cold restart on Android 11 and Android 16. The Android 16 emulator used 16 KiB pages with compatibility mode disabled. Static 16 KiB alignment passed for ARM64 and x86_64. Authenticated physical acceptance remains open in [#425](https://github.com/caliofmarian-ai/dropi-mobile/issues/425) and [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

Check **Profile → App information → Built-in bundle** for revision `4f27074`. In **My Deliveries → Order details** as the customer or **Order Queue → In delivery → View order** as the merchant, reopen an isolated Marketplace order. Verify **Checking transport assignment…** hides the old vehicle and tracking link, then check the current assignment or the unavailable state. In **Shop → P2P → My community offers**, compare **Expired** with the recorded moderation status on an isolated offer. Record the device, Android version, authorized role, result and retest in the matching issue.

When a customer or merchant reopens **Marketplace → Order details**, the app requests the current order and shows **Checking transport assignment…** while it waits. The previous vehicle and live tracking link remain hidden until that read succeeds. A successful response without recorded transport shows **Transport assignment unavailable**. The grouped standalone APK above includes the change. Physical acceptance remains tracked in [#425](https://github.com/caliofmarian-ai/dropi-mobile/issues/425).

In **Admin → Marketplace Overview → Review P2P Community Offers**, approval and repeat approval use the database expiry cutoff after locking the offer. The recorded decision time comes from the database, and a valid retry preserves the original decision and its single audit entry. The existing Android APK uses the same moderation response. Physical acceptance remains tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Admin → Marketplace Overview → Review P2P Community Offers**, the existing approval recovery read checks expiry against the database clock used by the moderation queue. A recorded approval is confirmed only for the current reviewer and while the offer is approved and unexpired. The read works with the existing Android APK. Physical acceptance remains tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

Marketplace order lists and details read only the fields needed for transport assignment from the current delivery leg in the order snapshot. The customer and merchant history use the same leg ordering. If the newest leg belongs to a different courier, the recorded assignment is unavailable even when an older leg matches. The existing Android APK uses the same responses. Physical acceptance remains tracked in [#425](https://github.com/caliofmarian-ai/dropi-mobile/issues/425).

In **Shop → P2P → My community offers**, the owner history response returns the existing listing details, declarations, recorded status and decision time. The internal review note and reviewer identifier stay in the moderation record. The current Android APK uses the same history endpoint. Authenticated physical acceptance remains tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P → My community offers**, an expired offer still displays **Expired**. If the stored status is pending review or approved, the card also shows that recorded moderation status. The read uses the existing owner history. Android acceptance with expired test offers remains tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P → Community Offer**, an open expiry calendar pauses day selection and month navigation during **Check previous submission**. The calendar explains the pause, preserves the chosen expiry, and becomes editable when the check finishes. The Android regression to run on a compatible build uses a stored test submission reference and an unsent draft. Physical acceptance remains tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52442365809/artifacts/18112951761) embeds `4168601f9831ad71d12444c001a078cc8d1a91e6` and groups [#1012](https://github.com/caliofmarian-ai/dropi-mobile/pull/1012) and [#1013](https://github.com/caliofmarian-ai/dropi-mobile/pull/1013). The retained archive expires `2027-01-05T03:51:27Z`. Archive SHA-256 `1a6008a61a018d6de7cf881d890d0ad19ea2af774776d46ea3be278518d08e85`. Extracted APK SHA-256 `ea19a5103b624e4095aff93332e27f47565a5c71f675de12cf5aedda411cbaa5`. [Build and emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/issues/275#issuecomment-8173593156) confirms APK v2 signing, installation, built-in revision and signed-out cold restart on Android 11 and 16. The Android 16 emulator had 16 KiB pages with compatibility mode disabled. Authenticated physical acceptance remains open in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362) and [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52427308932/artifacts/18104564371) embeds `2813a6254ea6becc93f7dcc62cf3ba02c2251fba` and groups [#1009](https://github.com/caliofmarian-ai/dropi-mobile/pull/1009) with [#1010](https://github.com/caliofmarian-ai/dropi-mobile/pull/1010). It is retained through 5 January 2027 at 01:57 UTC. Archive SHA-256 `aedcb03bbdb32d86f31b0bfa30c7cbb4a22b6578f842d3cb548783b8265a44c2`. Extracted APK SHA-256 `4ce46e6719f6f28774b8fc1c06b3a3234511f6681e8ce179f35b8c4e6ebc9bac`. The [exact-build emulator run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52429228025) verified APK v2 signing with the Android Debug certificate, installation, the embedded revision and signed-out cold restart on Android 11 and 16. Android 16 reported 16 KiB pages with compatibility mode disabled. [Release evidence](https://github.com/caliofmarian-ai/dropi-mobile/issues/275#issuecomment-8171206224) records the signer and native page alignment. Authenticated physical acceptance remains open.

On the customer **My Deliveries** list, the vehicle and its identifier are hidden until the current order read confirms the assignment. The card displays **Checking vehicle assignment…** on opening or refresh when it already has order data, then shows the recorded assignment or **Transport assignment unavailable**. The grouped standalone APK above includes this change. Physical acceptance remains tracked in [#425](https://github.com/caliofmarian-ai/dropi-mobile/issues/425).

For **Shop → P2P → Community Offer**, new submissions send the policy version shown next to the posting declarations. A mismatched version is rejected before recording an offer, while a recovered receipt retains the original version. Installed clients that omit the version continue to use the exact version shown in the previous standalone APK 2d0d046. The grouped standalone APK above includes this change. Physical acceptance remains tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52409055096/artifacts/18098329320) embeds `2d0d0469d0b310548218a2cf3e7cc455f2b5822e` and groups [#1006](https://github.com/caliofmarian-ai/dropi-mobile/pull/1006) with [#1007](https://github.com/caliofmarian-ai/dropi-mobile/pull/1007). It is retained through 4 January 2027 at 23:53 UTC. Archive SHA-256 `3a17c3565018dbdeda223969a486d4724ef59cb1d5113ce513aa92188007b57f`. Extracted APK SHA-256 `94edb7263ab0eb3283f1f6f47101e4547c6b02920a63c1329e39bc3f18ccb8cd`. The [exact-build emulator run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52412089625) verified APK v2 signing with the Android Debug certificate, installation, the embedded revision and signed-out cold restart on Android 11 and 16. Android 16 reported 16 KiB pages with compatibility mode disabled. [Release evidence](https://github.com/caliofmarian-ai/dropi-mobile/issues/275#issuecomment-8168471172) records the signer and native page alignment. Authenticated physical acceptance remains open.

In **Shop → P2P → My community offers → View offer details**, the owner can read the stored posting declarations beside the recorded policy version and acceptance time. Older records show **Not recorded** for absent responses. The grouped standalone APK above includes this change. Device acceptance remains in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P → Private parcel**, the saved-address picker keeps **Edit pickup address manually** or **Edit delivery address manually** available while the lookup loads, refreshes or shows results. The action returns focus to the same draft field. The grouped standalone APK above includes this change. Device acceptance and the remaining map-pin and currency work are tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52390004208/artifacts/18089767987) embeds `8c96dac5a6e1b27b2d0dfbd17f1afff11db2c99c` and groups the store filter shortcuts from [#1003](https://github.com/caliofmarian-ai/dropi-mobile/pull/1003) with the recorded trust score display from [#1004](https://github.com/caliofmarian-ai/dropi-mobile/pull/1004). In **Admin → Marketplace Overview**, **Pending Stores**, **Active Stores** and **Suspended** open **Review Stores** at the matching filter. Each store row displays its recorded trust score. Archive SHA-256 `a067a5374f5c45f9d6fcf4ec432419696d112c6441af131b0ebf2100a66e9cc3`. Extracted APK SHA-256 `8c2ec79993fc3c5c254c6f816233f170e72f6966e53e946f2864dc62db7a253e`. The archive is available through 2027-01-04 21:50 UTC. The [Android 11 and 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52393040469) verified the APK signature, installation, the embedded revision, guest navigation and signed-out state after a cold restart. Authenticated physical acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52371374556/artifacts/18082188246) embeds `2c50aef82b31d0c62a3973364ef903e0eb9ce696` and pairs the store directory authority in [#1000](https://github.com/caliofmarian-ai/dropi-mobile/pull/1000) with the Android display in [#1001](https://github.com/caliofmarian-ai/dropi-mobile/pull/1001). In **Admin → Marketplace Overview → Review Stores**, the page shows **Checking stores…** until the selected filter and page have a successful read. A failed or paused read shows **Store list unavailable** and **Retry**. Archive SHA-256 `7301966357fff4e5a9a8c05da04adbede155734a64b9f5225c014f65271298dd`. Extracted APK SHA-256 `5b14f0922306cc677a2ab5603a8c6a7385eb0627e07509967765374ab707588e`. The archive is available through 2027-01-04 19:59 UTC. The [Android 11 and 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52374197522) verified the APK signature, installation, the embedded revision, guest navigation and signed-out state after a cold restart. Authenticated physical acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52348005555/artifacts/18072637621) embeds `c7fc10682e24acc1c25b159658149de364863d7b` and groups [#997](https://github.com/caliofmarian-ai/dropi-mobile/pull/997) and [#998](https://github.com/caliofmarian-ai/dropi-mobile/pull/998). In **Admin → Marketplace Overview**, **Store Health Summary** and **Trust Score Distribution** use all stores, including closed stores and all directory pages. **Pending P2P** displays a count after a confirmed read and offers **Retry pending offers** when that read fails. Archive SHA-256 `f581bc17f5542324752fdc56b08797c8bde133a08fc5b4e69e594b89acd737c0`. Extracted APK SHA-256 `ab4816b194131099ab2d2a5977c5ef8b785f699e6f9f2c7bfc4331eb60f53158`. The archive is available through 2027-01-04 17:46 UTC. The [Android 11 and 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52350900082) verified the APK signature, installation, the embedded revision, guest navigation and that the app stays signed out after a cold restart. Authenticated physical acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71) and [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52327174287/artifacts/18064037147) embeds `da43d69c00530b08da4c89d880fea5f8b30befed`. In **Admin → Marketplace Overview → Pending Products**, the card shows the result of the current read and offers **Retry pending products** after an error. It uses [#995](https://github.com/caliofmarian-ai/dropi-mobile/pull/995)'s administrator checks and contains [#996](https://github.com/caliofmarian-ai/dropi-mobile/pull/996)'s display. Under **Merchant order queue → Manage store → Manage Products**, the bundle retains name search and the **Suspended** filter. Archive SHA-256 `1bfa9d609db5c524e93bbd866c93aa4c6a57deca06a5baf69b07b90dafac0e94`. Extracted APK SHA-256 `df390969ac61e890136255b2f9399fbfac3217dbb687673467760f936eaced39`. The archive is available through 2027-01-04 15:48 UTC. The [Android 11 and 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52329775937) verified installation, the embedded revision, signed-out navigation and persistence after a cold restart. Physical acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

**Admin → Marketplace Overview → Store Health Summary** and **Trust Score Distribution** use one complete store aggregate, including closed stores and all directory pages. The aggregate checks the current administrator in the same snapshot. A failed or paused read shows **Unavailable**, and a failed read offers **Retry store summary**. The presentation is included in the current standalone APK. Authenticated physical acceptance remains pending.

**Admin → Marketplace Overview → Review Stores** checks the current administrator in the same read snapshot as its filtered page and total. A failed read uses **Store list unavailable** and **Retry** on the existing standalone APK. The isolated MySQL scenario covers deactivation, a role change and restoration of the original page. Authenticated physical acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

**Review Stores** waits for a successful read of the selected filter and page before showing the list and total. **Checking stores…** appears during a fresh read, including retry and pull to refresh. A failed or paused read shows **Store list unavailable** and **Retry**. The current standalone APK includes this client behavior. Authenticated physical acceptance remains in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

**Admin → Marketplace Overview → Pending Stores**, **Active Stores** and **Suspended** open **Review Stores** at the first page of the corresponding filter. The directory uses its existing authorization and read controls. **Trust Alerts** and **Avg Trust Score** are display metrics. The current standalone APK includes these shortcuts. Authenticated physical acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

**Review Stores** shows each store's recorded trust score from the same authorized page as its status and zone. The Marketplace Overview links to this directory for score review. Score recalculation and badge overrides remain outside this Android flow. The current standalone APK includes the score display. Authenticated physical acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52306548687/artifacts/18053954616) embeds `f571cadaee45a79ccc12bd12074349698bdcc618` and groups [#993](https://github.com/caliofmarian-ai/dropi-mobile/pull/993) and [#994](https://github.com/caliofmarian-ai/dropi-mobile/pull/994). In **Merchant order queue → Manage store → Manage Products**, search by name, apply **Suspended** and read the saved moderation reason when it exists. Archive SHA-256 `77a5dbbbfeccbb118f1f9cef3a094a05e5ec3639f4f4ae83aca92238efaac7d4`. Extracted APK SHA-256 `dc13c95c80bf583fa0109aab608f65faf07f0011cfc1cc5e778d3e2d9fe7b3b6`. The archive is available through 2027-01-04 13:54 UTC. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52309384339) verified installation, the built-in revision, signed-out navigation and persistence after a cold restart. Physical Merchant acceptance remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

**Admin → Product Moderation** uses the current administrator account to read pending or reviewed products and to record a decision. A denied read uses the existing queue retry state. A denied decision leaves the saved product and decision audit intact. The queue checks access, page and count in one snapshot. The decision holds the administrator record through the write. The standalone Android APK uses the same server contract. Physical acceptance remains pending.

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52276628287/artifacts/18044695522) embeds `51af6257e1ee638690b2fc82d969cffa79e3f5f9` and groups [#990](https://github.com/caliofmarian-ai/dropi-mobile/pull/990) and [#991](https://github.com/caliofmarian-ai/dropi-mobile/pull/991). In **Shop → P2P → Community Offer**, the seller can identify a photo that cannot be sent, open **View my offers** after hitting the active-offer limit, and use **Check previous submission** after an uncertain reply. The draft stays editable. The archive is available through 2027-01-04 10:53 UTC. Archive SHA-256 `9ce4bd8467645d155c0e5bed8ccec54a42d5dd60fda347e6b91f968a6677ded0`. Extracted APK SHA-256 `cc142e4baba5997f2b8b97ca5d2ef41c697e018088df9d28858318cdf2c034c8`. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52279952204) verified installation, startup, signed-out navigation and restart, password recovery entry and guest/demo. Authenticated physical acceptance remains open in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52258369509/artifacts/18035179408) embeds `a1b210a0687f220fdb64c9cf9d4e1f780fed7ef8` and groups [#988](https://github.com/caliofmarian-ai/dropi-mobile/pull/988) and [#989](https://github.com/caliofmarian-ai/dropi-mobile/pull/989). **Shop → P2P → Private parcel** distinguishes confirmed submission rejection from an unconfirmed response. **Admin → Marketplace Overview → Review P2P Community Offers** explains the existing three-photo limit before approval. The archive is available through 2027-01-04 08:56 UTC. Archive SHA-256 `9d84ad2ff03a6e29ea69395f36b44d0b5e4b9277524dbca9e56548e0aea7dbf3`. Extracted APK SHA-256 `e8ccd61911911056349328ae79bd4888629253304070aef5684448776c95b379`. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52261111748) verified installation, startup, signed-out navigation and restart, password recovery entry and guest/demo. Authenticated physical acceptance remains open in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362) and [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52033072387/artifacts/17946242106) embeds `e0dcf88bbe352b40160a4d61e1803ea054a89e06` and includes [#956](https://github.com/caliofmarian-ai/dropi-mobile/pull/956). In **Profile → Profile language**, a personal account can save English, Romanian or Tagalog. The confirmed preference changes the main Profile labels and the sign-out confirmation. The archive is available through 2027-01-03 01:02:58 UTC. Archive SHA-256 `4e13fe5503c90444b2d53bcf469c0522d7907155070a28c9671915ede820dd57`. Extracted APK SHA-256 `15aac43b32671124736f49762b68b5027b3e28428c20be91c41c5a12d27e9f4f`. The APK keeps the existing test package and signer. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/52035385476) verified installation, startup, signed-out navigation, local demo restoration and the embedded revision. Account persistence was verified in isolated MySQL. Authenticated physical acceptance and broader localization remain open in [#169](https://github.com/caliofmarian-ai/dropi-mobile/issues/169).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51874350889/artifacts/17883314868) embeds `a78a5c80141271caef90e7eb7a796baab56ffaae` and groups [#912](https://github.com/caliofmarian-ai/dropi-mobile/pull/912), [#913](https://github.com/caliofmarian-ai/dropi-mobile/pull/913), [#915](https://github.com/caliofmarian-ai/dropi-mobile/pull/915), [#921](https://github.com/caliofmarian-ai/dropi-mobile/pull/921), [#931](https://github.com/caliofmarian-ai/dropi-mobile/pull/931). It keeps the confirmed profile photo across restarts, recovers Community Offer food acknowledgements, offers manual editing when saved parcel addresses do not match, pages the merchant catalogue, and validates stock text before both product save actions. The archive is available through 2027-01-02 01:16:20 UTC. Archive SHA-256 `c2dc55f1e8f5bd7ade6a18176e706284e80e367986dedac72ce0c9a0cb1e8f0f`. Extracted APK SHA-256 `6984941ecf7470d9588d6f1cc7e65ff3042ea7160fe39376f3be2921d0c842b7`. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51876275167) verified this exact APK's signature, installation, startup, signed-out navigation, local demo restoration and embedded revision. The APK keeps the existing test package and signer. Authenticated physical acceptance remains open in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-8081187776).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51732557096/artifacts/17828403807) embeds `05adb5a3d581bfeaf36b14f9dc7bc239fe23f2f3` and includes [#909](https://github.com/caliofmarian-ai/dropi-mobile/pull/909) and [#910](https://github.com/caliofmarian-ai/dropi-mobile/pull/910). In **Merchant order queue → Manage store → Manage Products → Product details**, an interrupted read offers **Retry product**. In **Marketplace → Community offers → View offer details**, the offer number stays visible while rechecking and the same offer can be retried. The archive is available through 2027-01-01 05:48:50 UTC. Archive SHA-256 `80ff373270a3dc644f7a0c7990316c95e5ffe2f75fa5377d9458ae2f128b1187`. Extracted APK SHA-256 `450887ca3efc12ee3b9033f4d9f06ac0629ae79c7ca28101970794c8598a4e6f`. The APK keeps the existing test package and signer. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51734631903) verified installation, startup, signed-out navigation, local demo restoration and the embedded revision. Authenticated physical acceptance remains open in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51702434907/artifacts/17815519534) embeds `5161a5ecfbd5b0408d7d4c84317dbece2107f1c6` and includes [#905](https://github.com/caliofmarian-ai/dropi-mobile/pull/905) and [#906](https://github.com/caliofmarian-ai/dropi-mobile/pull/906). In **Merchant order queue → Manage store**, the dashboard checks the current store on return and retries statistics and recent products separately. **Store Setup** checks the store before opening **Create Store** or **Edit Store**. The archive is available through 2027-01-01 01:49:16 UTC. Archive SHA-256 `63981d0fe8e4ccb2f582703b70426536aaaa6c60efe0db9ccc40edca4795226c`. Extracted APK SHA-256 `88f57973a7f9f4a9c05e3ea3de1f8c8f17cd7a50e3a29359da36eddfa8009498`. The APK keeps the existing test package and signer. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51704556089) verified installation, startup, signed-out navigation, local demo restoration and the embedded revision. The first Android 16 attempt lost ADB transport before installation. The targeted retry passed on the same APK. Authenticated physical acceptance of the merchant changes remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51678443381/artifacts/17806447402) embeds `9a6b5b601227131b586338768fad2f08854eba86` and includes [#902](https://github.com/caliofmarian-ai/dropi-mobile/pull/902) and [#903](https://github.com/caliofmarian-ai/dropi-mobile/pull/903). In **Marketplace → Cart**, an unavailable item stays visible and removable after **Refresh prices and stock**. **Delivery address** shows a correction before checkout for invalid lengths. The archive is available through 2026-12-31 22:48 UTC. Archive SHA-256 `fbb84dadfb0b1c90c67b5f8ece96f76a640a03ea0c55f7d51541e1028c3fec85`. Extracted APK SHA-256 `e4bce9fb32f6fa7e50c992d03257c41e7176bdb373416d06e77be48dac5b6aa6`. The APK keeps the existing test package and signer. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51681157976) verified installation, startup, signed-out navigation, local demo restoration and the embedded revision. The first Android 16 attempt lost ADB before installation. Its targeted retry passed on the same APK. Authenticated physical acceptance of the cart changes remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

The Android emulator regression checks the required-field messages for empty **Login** and **Forgot password?** submissions on the installed owner APK. These cases stop before authentication or sending a recovery code. Physical acceptance remains in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

The Android emulator regression restores the local Customer demo, signs out through **Profile → Sign Out**, then verifies that a cold restart still opens login before switching to the Delivery Partner demo. It exercises the installed owner APK without production credentials. Physical acceptance with an authorized account remains open in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

The Android emulator regression for **Delivery Partner → Logistics** checks the full unavailable explanation and verifies that the status panel has no interactive controls. The check uses the installed standalone APK in visual demo mode. Authenticated physical acceptance remains open in [#468](https://github.com/caliofmarian-ai/dropi-mobile/issues/468).

In **Shop → P2P → Private parcel**, a retry with the same submission reference can recover the saved request when only the capitalization or spacing of the same operating zone differs. It keeps the original zone, request and audit record. A different operating zone or changed parcel details still block the retry. Physical acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Admin → Marketplace Overview → Review P2P Community Offers**, retrying the same recorded approval with the same moderator and note confirms the original decision while the offer is approved and unexpired. The retry leaves the original timestamp and audit entry intact. The existing Android client can display the successful response. Physical acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P → Private parcel**, a confirmed access denial now shows **Parcel submission denied** with the server reason. The draft stays in place, and the receipt check can still recover any earlier unconfirmed attempt. The change is in the grouped standalone Android APK above. Physical acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Shop → P2P → Community Offer**, losing the active C1 customer role now returns the account eligibility message. The installed Android form retains the draft and can distinguish the rejection from an interrupted submission. The same server eligibility decision applies to private parcel requests. Acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364) and [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Shop → P2P → Community Offer**, the server returns a category correction when the selected category is no longer eligible. Both submission paths reject it before saving the offer, its photos or a receipt. The existing Android client displays the correction while retaining the draft. Acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The standalone Android APK workflow estimates artifact capacity before dependency installation. It includes all unexpired repository artifacts and space for the APK and emulator evidence within the existing 2 GiB limit. When blocked, it reports how much space is missing and projects a retry time from known expirations when possible. The workflow requires exactly one release APK and records its embedded revision and SHA-256 after upload. Account-level allowance and the downloaded Android artifact still require verification at dispatch and delivery. The grouped APK passed both storage gates before the successful delivery below. See [#275](https://github.com/caliofmarian-ai/dropi-mobile/issues/275).

In either signed-in **Notifications** inbox, **Read all** stays available when a loaded message is unread and the separate count returns zero or is unavailable. The number displayed still comes from the successful count response. Physical Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Shop → P2P → Community Offer → Offer expiry**, **Go to current month** takes the calendar back from a future month. The selected expiry changes only when the seller selects an eligible date or uses the existing clear action. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51662529727/artifacts/17800866021) embeds `f73050de124e0e2988eeab7c0b87b7bb4e484f26`. It groups [#899](https://github.com/caliofmarian-ai/dropi-mobile/pull/899) and [#900](https://github.com/caliofmarian-ai/dropi-mobile/pull/900) for fresh store information on product details and correction of cart quantities after a stock change. The archive is available through 2026-12-31 20:50 UTC. Archive SHA-256 `ffc98c6f633d40a1c0ab2270e228a567bb4daa196d216fc39cccd99dc8b174a0`. Extracted APK SHA-256 `00f8af9548e9a9fb3272fd55de425299a4a23f0629d9931e4007a163350eaeb6`. The APK keeps the previous test package and signer. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51664839137) verified installation, startup, signed-out navigation, local demo restoration and the embedded revision. Authenticated physical acceptance of the two Marketplace flows remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

The previous [standalone Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51635827680/artifacts/17788947098) embeds `0230baa8e288a36978f21bd93b3e0ab67a7ab4f9`. It groups [#896](https://github.com/caliofmarian-ai/dropi-mobile/pull/896) and [#897](https://github.com/caliofmarian-ai/dropi-mobile/pull/897) so reopening Marketplace and the storefront refreshes the selected catalogue page. The archive is available through 2026-12-31 17:50 UTC. Archive SHA-256 `6e596c472dd271d9abb09835d01eaa76c12a503150ffad3e6d60200035486f05`. Extracted APK SHA-256 `b1e8744139015cc21e1cd251af4f9313fa32487d396209d4cbdc2cd7217666a8`. The APK keeps the previous test package and signer. The [Android 11 and Android 16 (16 KiB) emulator checks](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51638088323) verified installation, startup, signed-out navigation, local demo restoration and the embedded revision. Authenticated physical acceptance of the two Marketplace flows remains open in [#71](https://github.com/caliofmarian-ai/dropi-mobile/issues/71).

The [earlier grouped Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51589512031/artifacts/17773028998) embeds `8c23fd1b80ec974705b95d90d57977f8e5f67061` and includes 29 application PRs since the 21 December build. The archive is available through 31 December 2026 at 13:53 UTC. Archive SHA-256 `97b60933627b653e8ca288b9d7731eb177b2ab193df78c216d83eee2a89956c0`. Extracted APK SHA-256 `04947bce2f0ecc73885e1446f3ee0cb9974c772f9e01baf5a471df849903aaa5`. [Android 11 and Android 16 with 16 KiB pages](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/51598857999) installed this exact APK and checked startup, signed-out navigation, local demo restoration and the embedded revision. The test APK retains package `space.manus.dropi.mobile.t20260627`, version code 1 and the previous owner APK's debug signer. The [12-flow acceptance matrix](SESSION_HANDOVER.md#2026-12-23--grouped-standalone-android-acceptance-before-delivery-275) tracks authenticated physical checks, which are pending.

In the signed-in **Notifications** inbox, the settings gear opens **Notification preferences** from either the tab or the standalone inbox. The standalone inbox keeps its back action. Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Shop → P2P → Private parcel**, the submit button names the pickup or delivery location while a GPS capture is in progress. The relevant address field still offers **Cancel location capture**. The submit action stays disabled until the capture settles. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

The [previous grouped Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50823869098/artifacts/17449561035) embeds `5227739b2810493846051b83437712fc12d57559` with #828 and #829. The archive is available through 28 December 2026 at 14:54 UTC. Its [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50827484738) covers installation, signed-out navigation and local demo restoration. Authenticated phone acceptance remains in #103 and #364.

In **Notifications**, opening a message shows its recorded date and time in the device locale. Collapsed rows keep the short timestamp. Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Admin → Marketplace Overview → Review P2P Community Offers**, the full-screen evidence photo displays its offer reference above the photo number, including when moving between photos. The preview still requires the current authorized queue. The grouped APK includes this change. Physical Android acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The [previous grouped Android test APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50801600838/artifacts/17438571966) embeds `08e48f731685016a1123e108881cff36d4a6042e` with #826 and #827. The archive is available through 28 December 2026 at 12:48 UTC. Its [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50804216032) covers installation, signed-out navigation and local demo restoration. Authenticated phone acceptance remains in #103 and #362.

In **Shop → P2P → My private parcels**, opening a parcel from its receipt displays the selected request reference above its loading or results state. **Show all private parcels** returns to the searchable history. Details still require a fresh authorized read. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Notifications**, each unread message displays **Unread** beside its timestamp using the account inbox's read status. The text stays visible while a read update is pending or fails, and disappears after the refreshed inbox confirms the message was read. The grouped APK includes this change. Physical Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

The [previous grouped Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50782473295/artifacts/17430852306) embeds `2b3fa30804b27fb6e2b1089678e3f5f229723531` and includes #824 and #825. The archive is available through 28 December 2026 at 10:59 UTC. The [Android 11 emulator run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50785595961) verified installation, the embedded revision and signed-out navigation. Authenticated physical acceptance remains open in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364#issuecomment-7909933083).

In **Admin → Marketplace Overview → Review P2P Community Offers**, the decision check displays the selected offer reference. If the result needs a retry, the queue message identifies that same offer until the next successful authorized queue read. Physical Android acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Admin → Marketplace Overview → Review P2P Community Offers**, the pending queue search accepts the displayed reference, such as **Offer #42**, as well as a number or title. A typed query remains editable during refresh. Offer cards and moderation actions still require a fresh authorized queue read. Physical Android acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Notifications**, **Read all** keeps the inbox in place while the action refreshes read status. The button displays **Marking as read…** and stays disabled until the action settles. The refreshed inbox supplies the result. Physical Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Notifications**, the inbox keeps **Read all** available when the unread-count request is unavailable and the loaded inbox contains an unread message. The unread total appears only when the count request succeeds. Physical Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Shop → P2P → My private parcels**, **Show all private parcels** exits a request opened from its receipt, including during refresh and when the requested record is unavailable. The regular reference search retains **Clear**. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Shop → P2P → My private parcels**, the cancellation prompt names the selected request reference. TalkBack announces that same reference on the cancel and confirm controls. The prompt still requires an explicit confirmation. Android device acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Live Tracking**, **Retry tracking** appears below the delivery title and remains visible when delivery stops or position details are scrolled. It is available for a retryable interruption and uses the existing session verification. Physical Android acceptance is tracked in [#396](https://github.com/caliofmarian-ai/dropi-mobile/issues/396).

In **Notifications**, an open unread message offers **Retry marking as read** if its read-status update fails. Retry sends the same notification and account IDs while the message remains open. Physical Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Shop → P2P → My community offers**, **View offer details** opens the same refreshed owner record as a submission receipt and shows its saved description. A missing description shows **Unavailable**. Opening an offer from search results makes **Back to search results** available with the same search text. **Show all offers** clears the search and remains available from receipts. Physical Android acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The [owner APK verified on Android 11](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50761314413/artifacts/17421657461) embeds `510bae44edfe7af00ea28a505a13a4e928b4c7a2` and includes the notification changes in #822 and #823. The archive is available through 28 December 2026 at 08:48 UTC. [Build, signature, emulator and pending physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7906771967).

In **Shop → P2P → My private parcels**, the reference field and its text stay available during refresh and retry in the current session. **View this request** from a receipt refreshes the owner's history and shows the record that matches both the saved ID and reference. A missing receipt record is reported after the refresh. Editing or clearing the reference returns to normal search. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Shop → P2P → My community offers**, refreshing the list keeps the search field and its text in place while the existing loading or retry state hides the offer cards. Opening an exact receipt still shows the corresponding record without the search field. Physical Android acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P → Private parcel**, each saved address choice shows its label and full address before selection. Android accessibility reads both together and indicates the selected row. The existing per-endpoint confirmation still applies the address only to the draft. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Notification Preferences**, saving a switch keeps the list at the current scroll position while the app rereads the account settings. The edited row shows the pending check and confirms the change only when the stored value matches. The switches stay disabled until that read settles. Physical Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Profile → Notification preferences**, a signed-in personal account can open the existing per-category settings and read the values stored for that account. The shortcut is hidden in demo and phantom sessions. Physical Android acceptance is tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

In **Live Tracking → Delivery stops**, **Go to position** scrolls to the position or connection message for the current Marketplace order or B2B mission. **Back to delivery stops** returns to the card for viewers who can read it. Both sections have accessible headings. Physical Android acceptance is tracked in [#396](https://github.com/caliofmarian-ai/dropi-mobile/issues/396).

In **Shop → P2P → My community offers**, sellers can search their saved offers by exact offer number or text in the title. **Clear** restores the history. An offer opened from its receipt opens the exact record and **Show all offers** returns to the full history. Physical Android acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P → My community offers**, the owner can see **Submitted at** on each saved offer, including offers still awaiting moderation. The time comes from the saved offer and uses the device locale and timezone. Missing or invalid timestamps display **Unavailable**. Physical Android acceptance is tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P**, **Go to parcel form** and **Go to parcel history** scroll to the existing private parcel sections. Both shortcuts preserve the draft and history filter. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Shop → P2P → Private parcel**, pickup address, delivery address, package description and weight have persistent visible labels and screen-reader names. The labels remain visible with typed or reused addresses. Physical Android acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

In **Shop → P2P → My community offers**, the owner can see **Accepted policy version** and **Rules accepted at** from the saved offer. The acceptance time uses the device locale and timezone. Either field displays **Unavailable** when its own evidence is missing or invalid. Authenticated physical Android acceptance remains open in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

In **Shop → P2P**, new and recovered Community Offer receipts display the offer number. **View this offer** refreshes **My community offers** and shows the matching owner record. **Show all offers** clears the filter. If the refreshed history lacks the record, the screen identifies it as unavailable in history. Authenticated physical Android acceptance remains open in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50602573114/artifacts/17356493546) embeds `fbec7f8c9754931654d2f772244fe87b8e0a7a2e` with #797 and #798 at app/runtime 1.0.3, target API 36. APK SHA-256 `2ff281facac77c1e16b5713b2ca5dc6194a348dd1bdc9666554955a0101ca017`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50604389222/artifacts/17356759754) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 08:54:32 UTC. [Authenticated physical Live Tracking acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/396#issuecomment-7883823162) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50602515557/job/156140454969). Railway deployed the same revision as `5ddcde8e-5afb-494b-b7d7-e87251ceffcf`.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50592172499/artifacts/17352723232) embeds `ec8a570d0df6826a11b14fe70a96b350f6d0f5f4` with #794 and #795 at app/runtime 1.0.3, target API 36. APK SHA-256 `0668a9eb9b773a6d76b7c48a168f9e077322da19287552e92c3c204eb71804a9`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50593954108/artifacts/17352084526) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 06:59:21 UTC. [Authenticated physical Live Tracking acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/396#issuecomment-7882321392) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50592126158/job/156108140117). Railway deployed the same revision as `8f15f865-2c67-4050-afb8-5727c4b504f2`.

**Live Tracking** labels the telemetry timestamp **Position recorded at** and the diagnostics control identifies live or last known readings. Expanded diagnostics use full measurement labels and wrapping rows for larger Android text. TalkBack announces each label and its value together. Missing readings show **Unavailable**. The stops-read timestamp remains in its own card. Physical Android acceptance is pending in [#396](https://github.com/caliofmarian-ai/dropi-mobile/issues/396).

**Live Tracking → Delivery stops** shows **Stops checked** with the device-local time of the successful authorized read. It disappears while checking or when stops are unavailable. The position update keeps its own timestamp. Physical Android acceptance is pending in [#426](https://github.com/caliofmarian-ai/dropi-mobile/issues/426).

**Live Tracking** identifies the selected record as **Marketplace order #…** or **B2B mission #…**, so identical numeric IDs are distinguishable. The title is accessible as a heading. Physical Android acceptance is pending in [#396](https://github.com/caliofmarian-ai/dropi-mobile/issues/396).

In **Live Tracking → Delivery stops**, a successful participant read shows the recorded mode and assigned vehicle separately. Marketplace uses the validated delivery assignment. A B2B mode without a recorded vehicle displays **Vehicle assignment unavailable**. The separate position diagnostics remain unchanged. Authenticated physical Android acceptance is pending in [#425](https://github.com/caliofmarian-ai/dropi-mobile/issues/425).

In **Shop → P2P → My private parcels**, the customer can find their own requests using the reference shown on the confirmation. The history distinguishes an empty filter result from an empty account history, and a confirmed receipt clears the filter. Android device acceptance is tracked in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

On a confirmed private parcel receipt, **View this request** opens the history with its reference filled in. When the result is uncertain, **View private parcels** opens the unfiltered owner history. Physical Android acceptance is pending in [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362).

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50586850736/artifacts/17350218566) embeds `002b14baa0de79d3368d2d328741f31af4839dcf` with #791 and #792 at app/runtime 1.0.3, target API 36. APK SHA-256 `50ff9a2c2cf06a05b6679d7882463665634093e9d3a3f314e2714526fac4d827`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50588236074/artifacts/17350483177) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 05:53:43 UTC. [Authenticated physical parcel acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/362#issuecomment-7881526865) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50586800228/job/156091738113). Railway deployed the same revision as `237e0ff8-de94-4a03-a921-a66aeb42c8aa`.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50576360039/artifacts/17345784340) embeds `fb92ae2cff6ae5b3db90518d9055be29d1bd0fce` and includes #788 and #789 at app/runtime 1.0.3, target API 36. APK SHA-256 `861b53b1851237e9bcf89951f3de15e5e42b6aeb25c83d16011e3b7ee55dab05`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50577817107/artifacts/17345674809) verifies APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 03:52:11 UTC. [Authenticated physical moderation acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/364#issuecomment-7880094437) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50576311353/job/156059378990). Railway deployed the same revision as `dcefb3fb-feed-47fa-95cc-0ce00b3489c6`.

In **Admin → Marketplace Overview → Review P2P Community Offers**, the moderator can search pending items by the offer number shown to the seller or by title. The queue distinguishes no matches from an empty queue, and changing the search clears any approval confirmation. Android device acceptance and the next grouped APK are tracked in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The moderation card shows the recorded operating zone or **Unavailable**. Before approval, the confirmation identifies the offer number and the recorded zone when available. Physical Android acceptance is pending in [#364](https://github.com/caliofmarian-ai/dropi-mobile/issues/364).

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50565262998/artifacts/17341341985) embeds `64920278a7088f8d403da26127346dead6fb5d49` and includes #785 and #786 at app/runtime 1.0.3, target API 36. APK SHA-256 `37ae4f37b0e0767e1b25afeb339a75a9c32f9369c741c931cb831ca007b512dd`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50566815388/artifacts/17341437019) verifies the APK v2 signature, successful installation, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires 2026-12-27 01:47:36 UTC. [Authenticated physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7878567995) is pending. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50565185722/job/156024480838). Railway deployed the same revision as `ec3c5fec-f5bc-4853-830c-ab27edc7f210` and the public read-only health endpoint returned `ok: true` at 01:52:33 UTC.

In **Notifications**, tap a row to read its full title and message, including notifications already read. Opening an unread row marks it as read and keeps the message visible while read status refreshes. Pulling to refresh or returning to the foreground starts a fresh inbox read. Android device acceptance and the next grouped APK are tracked in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103).

Customer registration and recovery on the same account were repaired in [#520](https://github.com/caliofmarian-ai/dropi-mobile/pull/520) and [#524](https://github.com/caliofmarian-ai/dropi-mobile/pull/524). The [standalone Android build](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47365963434) for `dc39954b` passed the [Android emulator navigation test](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47369095173). That test covers installation, login-screen navigation, registration-screen navigation and return. Physical-device acceptance remains open.

The first [SMTP recovery check](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47362673036) failed. After the sender configuration was repaired, the [QA recovery request](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47368876847) succeeded and receipt was confirmed separately in the authorized inbox. The normal production login and protected profile read also succeeded for the existing C1 customer `human.customer` on revision `dc39954b`. The Delivery Partner reset and acceptance criteria remain tracked in [#379](https://github.com/caliofmarian-ai/dropi-mobile/issues/379).

For acceptance tests, select an existing identity from [the canonical role registry](../shared/test-role-accounts.ts). Under the [owner decision in #397](https://github.com/caliofmarian-ai/dropi-mobile/issues/397), implemented in [#398](https://github.com/caliofmarian-ai/dropi-mobile/pull/398), the server bootstrap password initializes a new identity or fills a missing hash. Reconciliation preserves existing password hashes. An individual account can use its own recovered password. Use the existing role that matches the feature being tested.

For [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362), an unconfirmed private parcel submission can be checked from the personal customer's open P2P form. The read uses that attempt and returns the saved reference and status. An unchanged retry still reuses the attempt. Android delivery and physical acceptance are recorded separately.

In **Shop → P2P → My private parcels**, each screen opening waits for a read for the current session before showing saved addresses and parcel actions. If the read fails, the customer can retry in place. Physical Android acceptance stays open in #362.

For [#362](https://github.com/caliofmarian-ai/dropi-mobile/issues/362), **Check parcel submission** can also recover an interrupted receipt after reopening the app on the same device and signing in to the same personal account. The device keeps only the opaque attempt reference for the lookup. The server verifies ownership and returns the saved reference and status. Physical Android acceptance is pending.

In **Admin → Marketplace Overview → Review P2P Community Offers**, the first **Approve** opens a confirmation that explains buyer visibility. **Confirm approval** submits the decision for the currently loaded offer. Refreshing or leaving the queue dismisses the confirmation. Physical Android acceptance is pending in #364.

In **Position Broadcasting** for Marketplace and B2B, returning to the screen or foreground checks the current delivery's recorded assignment before GPS can start. The check is scoped to the current session and delivery. A failed read offers **Retry vehicle assignment**. Physical Android acceptance is pending in #425.

In **Live Tracking** for Marketplace and B2B, a failed server session recheck hides the previous position and delivery stops. **Retry tracking** restores the view after authentication and a fresh stops read. The map data and Android device acceptance remain open in #396 and #426.

In **Shop → P2P → Private parcel**, applying a saved pickup or delivery address asks for confirmation if it would replace entered text or remove or replace an attached GPS point. Keeping the entered details leaves the draft intact. Physical Android acceptance is pending in #362.

The earlier [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50437973066/artifacts/17289687305) embeds `7ac886132979f450bc8a2a513caea08e1f3aae6d` and includes #751 and #752. The [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50440114407/artifacts/17290730517) confirms installation, the embedded revision, guest path, registration and recovery screens, local visual demo restoration, and the unavailable Logistics state. Authenticated physical acceptance remains open in [#103](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7860446606).

In **Admin → Marketplace Overview → Review P2P Community Offers**, the rejection form counts the trimmed reason against the existing 1,000-character limit. **Confirm rejection** becomes available when the reason is valid. Moderators can edit pasted text before submitting. Physical Android acceptance is pending in #364.

In **Shop → P2P → Private parcel**, editing only leading or trailing spaces preserves the attached GPS point because the submitted address is unchanged. Typing a different address removes that endpoint's point and explains how to attach it again. Physical Android acceptance is pending in #362.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50454642152/artifacts/17296708757) embeds `28b9e15321328b9d61ce6d4d33b32e674738cdbb` with #754 and #755. The [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50456571207/artifacts/17297391468) verifies the APK, signed-out navigation, demo restoration, the displayed built-in revision and unavailable Logistics. Use [the physical acceptance entry](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7862717099) for the authorized customer and moderator checks. The APK archive is available through 26 December 2026 at 06:51 UTC.

In **Admin → Marketplace Overview → Review P2P Community Offers**, each offer shows how many item photos are on record or that none are recorded. **View seller declarations** reports an unavailable attestation time when the record is missing or invalid. Physical Android acceptance is pending in #364.

In **Shop → P2P → Private parcel**, a mistyped weight shows an inline error and pauses submission until it meets the existing whole-gram range. Empty-weight and backend validation still apply at their existing boundaries. Physical Android acceptance is pending in #362.

In **Shop → P2P → Private parcel**, text exceeding the server's existing address or description limit shows an error beside the affected field and pauses submission. The limit applies after trimming surrounding whitespace, so pasted text stays editable. Physical Android acceptance is pending in #362.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50471498032/artifacts/17304056021) embeds `58c3212e91b96c8c03de412199e454a0ce4f14f2` and includes #757, #758 and #759. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50472914700/artifacts/17304340236) verifies installation, the APK v2 signature, the displayed built-in revision, signed-out navigation, demo restoration and unavailable Logistics. Use [the physical acceptance entry](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7864981393) for the authorized customer and moderator checks. The APK archive is available through 26 December 2026 at 09:51 UTC.

In **Shop → P2P → Private parcel**, pickup and delivery show their own GPS messages. Editing, replacing or collecting a new location for one endpoint leaves any notice at the other endpoint in place. Physical Android acceptance is pending in #362.

In **Admin → Marketplace Overview → Review P2P Community Offers**, food offers show each required seller field even when the stored declaration is incomplete or absent. Missing fields are labelled **Not recorded**. Prepared food includes the use-by or consumption date. The existing approval rules still apply. Physical Android acceptance is pending in #364.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50482708114/artifacts/17308825032) embeds `faac017c09a36cf4673b73758a6facabb7b669f7` and includes #761 and #762. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50484237028/artifacts/17307839140) verifies installation, the APK v2 signature, the displayed built-in revision, signed-out navigation, demo restoration and unavailable Logistics. Use [the physical acceptance entry](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7866655292) for the authorized customer and moderator checks. The APK archive is available through 26 December 2026 at 11:55 UTC.

In **Active → B2B Logistics**, the courier sees the recorded delivery mode and a separate vehicle assignment state before opening the mission. A mode alone displays **Vehicle assignment unavailable**. The card still opens the existing mission details. Physical Android acceptance is pending in #425.

In **Live Tracking → Delivery stops**, a successful authorized read shows the recorded addresses and marks pickup, destination and fallback map points unavailable. The position update still has its own live or last-known state. The map data and physical Android acceptance remain open in #396 and #426.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50493329068/artifacts/17311883491) embeds `68a1f6bacd3c27bccd83df4d1f8a5f34cf932215` and includes #764 and #765. The Android 11 x86-64 emulator verified installation, the APK v2 signature, the displayed built-in revision, signed-out navigation, registration and recovery navigation, local demo restoration and unavailable Logistics. [Emulator archive](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50494683047/artifacts/17312975249). The APK archive is available through 26 December 2026 at 13:44 UTC. [Physical acceptance for the B2B cards and Live Tracking](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7868242224) remains open.

In **Shop → P2P → Community offer**, the draft stays read-only while DROPi prepares photos and waits for moderation submission. The form shows **Submitting offer…**. A failed or recovered submission reopens the existing draft for editing. Physical Android acceptance is pending in #364.

In **Shop → P2P → My private parcels → View private addresses**, the authorized personal session shows the saved GPS point or **Saved GPS point unavailable** separately at pickup and delivery. Saved addresses remain visible and an unavailable point cannot be reused. Physical Android acceptance is pending in #362.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50499126343/artifacts/17314836213) embeds `53a201b9c689104a0fd7a323e43132555b46718d` and includes #767 and #768. The Android 11 x86-64 emulator verified installation, the APK v2 signature, the displayed built-in revision, signed-out navigation, registration and recovery navigation, local demo restoration and unavailable Logistics. [Emulator archive](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50500420355/artifacts/17314676963). The APK archive is available through 26 December 2026 at 14:42 UTC. [Physical acceptance for the Community Offer draft and private parcel history](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7869061922) remains open.

In **Admin → Marketplace Overview → Review P2P Community Offers**, the decision controls and rejection reason stay locked while DROPi verifies an approval or rejection, including after an interrupted response. **Checking moderation decision…** explains the wait. Physical Android acceptance is pending in #364.

In **History → Mission History** for couriers, completed B2B missions show the recorded mode and a separate vehicle assignment state. The history uses the same server transport authority as the active B2B list. A saved mode alone leaves the vehicle type unavailable. Physical Android acceptance is pending in #425.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50511825988/artifacts/17320455862) embeds `3ee1265a3795b374b661640cfdcb588c2d22a8ba` and includes #770 and #771 at app/runtime 1.0.3, target API 36. APK SHA-256 `7a4b5c118dd50049e21f55e686c7d82e038c7374835751959d9690873672f4d5`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50514154564/artifacts/17320476174) verified installation, the APK v2 signature, the displayed built-in revision, signed-out navigation, registration and recovery navigation, local demo restoration and unavailable Logistics. The APK archive is available through 26 December 2026 at 16:57 UTC. [Physical acceptance for B2B mission history and moderation receipt verification](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7871125635) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50511770095/job/155857428365). Railway deployed the same revision as `82b45856-a2a0-4723-89e5-1469c2caee2b` and served `GET /api/health` with HTTP 200 at 17:03:40 UTC.

In **Admin → Marketplace Overview → Review P2P Community Offers**, the preview shows **Loading photo…** for the selected photo. A failed transfer shows **Photo unavailable** and offers **Retry photo** when there is a known source. Selecting another photo starts an independent load. Physical Android acceptance is pending in #364.

In **Shop → P2P → Private parcel**, an empty pickup or delivery address explains why its **Use current location** control is disabled. Enter an address for that endpoint to enable attaching a GPS point. Physical Android acceptance is pending in #362.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50524146384/artifacts/17325305544) embeds `3b1c63a324fe71405463b785821ebc54c0b4ef86` and includes #773 and #774 at app/runtime 1.0.3, target API 36. APK SHA-256 `f2e277bb1d76cb1eff2be7e83b406b1ecec69cdaf767bfa567742be9f83f95d0`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50525906984/artifacts/17324608075) verifies installation, APK v2 signature, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. The APK archive is available through 26 December 2026 at 18:49 UTC. [Physical acceptance for the private parcel address guidance and moderation photo preview](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7872834895) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50524090226/job/155895659262). Railway deployed the same revision as `33bc040c-9932-4b41-9b2e-c195b6174889` and served `GET /api/health` with HTTP 200 at 18:54:39 UTC.

In **History → Mission History** for delivery partners, the list marks previously loaded completed missions while the app refreshes. If refresh fails, the existing retry remains available. An authorization rejection hides the rows. Physical Android acceptance is pending in #425.

In **Shop → P2P → My private parcels → View private addresses**, coordinate display uses the same validated points as address reuse. An invalid or incomplete saved point appears as **Saved GPS point unavailable** for its endpoint. The other endpoint and saved address text remain available. Physical Android acceptance is pending in #362.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50537317050/artifacts/17329862843) embeds `b4c9b509955bc4471b31834b80ba1d3617edaa14` and includes #776 and #777 at app/runtime 1.0.3, target API 36. APK SHA-256 `017864ba03939d98cf10d1fac8de068679db913beb277aceee6e2b661418ce15`. Archive SHA-256 `97ae6fbcf1be08dc996eea2eee419ae0e9d1f92ff8df9549807a70f1ca70e3ec`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50538841899/artifacts/17329794376) verifies installation, APK v2 signature, the displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. The APK archive is available through 2026-12-26 20:57:35 UTC. [Physical acceptance for the saved parcel GPS states and B2B history refresh](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7874650506) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50537114799/job/155936410062). Railway deployed that revision as `bdabf539-942d-44d7-bc52-e990b3091704` and served the read-only `GET /api/health` with HTTP 200 at 20:43:24 UTC.

In **Admin → Marketplace Overview → Review P2P Community Offers**, authorized moderators can tap **Refresh queue** from a loaded or empty queue. **Checking moderation queue…** appears while the fresh read runs. The existing retry and decision verification gates still apply. Physical Android acceptance is pending in #364.

In **Shop → P2P → Community offer**, sellers can clear the selected expiry on an unsent draft and then choose a new future date. Other draft fields stay in place. The existing required-expiry validation and submission lock still apply. Physical Android acceptance is pending in #362.

The previous [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50548806788/artifacts/17335280560) embeds `d5802c467f8e511c2a10d183f2c4cb0a8ab954c6` and includes #779 and #780 at app/runtime 1.0.3, target API 36. APK SHA-256 `5dd41b3899e3982b248d4377f8a10b041dfb5ab23d7e072ac9572769032ce749`. Archive SHA-256 `5e3f68cb0fd40b39c53579b4ebddd0ce3e5e26f95e74f6166d1fc4cc518f758a`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50550556635/artifacts/17335445536) verifies APK v2 signature, installation, displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires at 2026-12-26 22:55:06 UTC. [Authenticated physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7876271905) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50548688114/job/155972590101). Railway deployed the same revision as `fb8415ce-a8d9-42db-a23a-8e01a3f18491`. The public read-only health check returned HTTP 200 at 23:00:12 UTC.

In **History → Mission History** for delivery partners, completed B2B cards display the recorded completion date and time in device-local format. A missing or invalid timestamp shows **Completion time unavailable**. Physical Android acceptance is pending in #103.

In **Shop → P2P → Private parcel**, **Still required** lists the missing operating zone, addresses, description or weight before the request can be sent. Whitespace-only fields count as missing. Existing field validity, GPS and submission checks still apply. Physical Android acceptance is pending in #362.

The current [grouped standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50559978983/artifacts/17339241943) embeds `a3c39006925b8d5b6ac200132a8e34a7b4df00b0` and includes #782 and #783 at app/runtime 1.0.3, target API 36. APK SHA-256 `6979172e086a6d3d7526e650fced03ef8c4ffcc65b3002419478a4e4e8b7306a`. Archive SHA-256 `6554d467cb950e988c0d007b80b5ad2d5536db71cc5c43bbeca855afa0dfd0f8`. The [Android 11 x86-64 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50561505350/artifacts/17339377937) verifies APK v2 signature, installation, displayed built-in revision, signed-out entry, registration and recovery navigation, local demo restoration and unavailable Logistics. APK archive access expires at 2026-12-27 00:49:57 UTC. [Authenticated physical acceptance](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7877819796) remains open. EAS published this application revision on [development](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50559905614/job/156007846993). Railway deployed the same revision as `6123f973-4df3-4002-b1c2-9b192d1e3b57`. The public read-only health check returned HTTP 200 at 00:51:25 UTC.

## 1. Project isolation

This repository represents the **real DROPi multimodal logistics application/ecosystem**.

Do not import implementation truth, PR/issue status, design state or acceptance conclusions from sibling/unrelated projects unless the Project Owner explicitly commands a cross-project comparison.

## 2. Source-of-truth order

For a new working session:

1. Read `canonical/CURRENT_STATE.md`.
2. Read `canonical/AI_DEVELOPMENT_HANDOVER_CANON.md`.
3. Read `canonical/DELIVERY_MULTIMODAL.md` and other domain canon relevant to the task.
4. Inspect current `main`, active issues/PRs and tests before implementation.
5. Read `canonical/SESSION_HANDOVER.md` for historical continuity, but do not treat its old session timestamp/branch as current state when contradicted by current repository evidence.

Repository code/contracts remain the implementation source of truth. Canon remains the strategic/governance authority. Conflicts are documented and reconciled rather than silently ignored.

## 3. Canonical main checkpoint

In **Live Tracking** and **Mission Details**, invalid position samples are ignored before they can replace the last valid coordinates or advance the freshness timer. A valid zero coordinate is accepted. If no valid position arrives, tracking continues to wait. Physical Android acceptance is tracked in #396.

In **Mission Details → Broadcast Position** for B2B, DROPi checks the signed-in delivery partner's recorded mission before showing a vehicle or allowing GPS start. A mode alone leaves **Vehicle assignment unavailable** and offers a retry. The Marketplace assignment flow remains separate. Physical Android acceptance is tracked in #425 and #396.

In **Admin → Marketplace Overview → Review P2P Community Offers**, opening the queue waits for a new authorized read before showing offer evidence or review actions. A failed read shows **Retry**. Physical Android acceptance is tracked in #364.

In **Shop → P2P → My private parcels**, the saved request reference, readable status and recorded submission time identify a request after reopening the screen. In a personal session, **View private addresses** also shows the saved package description. A missing or invalid time is marked unavailable. Physical Android acceptance is tracked in #362.

In **Live Tracking**, the **Delivery stops** panel hides recorded addresses immediately when tracking explicitly rejects the current session or target. A temporary connection failure leaves the independent stops read available. On opening the panel, addresses wait for a fresh read. Physical Android acceptance is tracked in #396 and #426.

The production deployment procedure for the existing DROPi service is recorded in [Deployment](../DEPLOYMENT.md). For #274, the service settings preserve the existing build, migration, validation and restart commands before the legacy Railway config loader ends on 2027-01-01. The rollout receipt must identify the exact Railway revision, its startup validation and its health check.

In **Live Tracking → Show tracking details** and **Mission Details**, speed and heading display **Unavailable** when the current server sample lacks measurement evidence. A reported zero with that evidence stays visible. Older native broadcasters can still stream numeric values, and a legacy zero without evidence remains ambiguous. The availability markers travel with live and replayed samples. Existing numeric fields and trace storage are unchanged. Physical Android acceptance is tracked in #396.

On the pilot's **Broadcast Position** screen, an invalid latitude or longitude is skipped before queueing. **Last position queued** displays **Unavailable** for speed, heading or altitude absent from the device reading and shows measured zero correctly. Subscriber telemetry and trace storage still use the existing wire defaults for absent speed and heading. Physical Android acceptance and the wider tracking contract remain open in #396.

In **Admin → Marketplace Overview → Review P2P Community Offers**, reviewers can use **Previous photo** and **Next photo** in an open preview. The controls show the current position in that offer's gallery. A failed image retains its own retry. Refreshing the queue or losing access to the offer still closes its preview. Physical Android acceptance is tracked in #364.

In **Shop → P2P → Private parcel**, a recovered receipt displays **Private parcel already cancelled** when the saved request has been cancelled. The confirmation and the interrupted-reply message both link to **My private parcels** for the current session. An interrupted reply keeps the draft intact. Physical Android acceptance is tracked in #362.

In **Shop → P2P → Private parcel**, a retry with unchanged details in the same open screen and signed-in session reuses the parcel submission reference. The server returns the saved request when the first reply was interrupted. Each new request writes one parcel and one parcel creation audit. Reopening the screen after an interrupted reply requires reviewing **My private parcels**. The account-lifecycle CI scenario covers the write, interrupted client reply, concurrent receipt recovery, privacy restrictions and cancellation over HTTP against isolated MySQL. Physical Android acceptance is tracked in #362.

In **Shop → P2P → Private parcel**, a successful submission displays the saved request reference and offers **View private parcels**. The matching record in the signed-in customer’s refreshed history is marked **Last confirmed submission** for that session. An interrupted reply still leaves the draft available for review. Physical Android acceptance is tracked in #362.

The standalone Android build checks the bundle revision stored inside the APK before uploading it. This links **Profile → App information** to the GitHub build commit. The APK signature and emulator result remain separate evidence. See #103.

The current internal standalone APK embeds `2e2d36aae61c4e0e1d0c1a289eca3a40654a2eb2` and groups the Android changes through #749. The [build ZIP](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50418338279/artifacts/17280906964) is available until **2026-12-26 00:43 UTC**. The APK SHA-256 is `e0669c697405ed294d0b6ac5ca40259143cf266fa0eedce88f01f6c60b7ecb2a`. The [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/50420116879/artifacts/17281147001) verifies the archive, the embedded revision in **Profile → App information**, guest registration and recovery navigation, local demo restoration and the unavailable Logistics state. Authenticated physical acceptance remains open in #103, #362, #364, #425/#396 and #468. The [acceptance matrix and release evidence](https://github.com/caliofmarian-ai/dropi-mobile/issues/103#issuecomment-7857734708) identify the required isolated scenarios. The signed Play bundle has a separate release gate.

In Android **Profile → App information**, use the running bundle's version, update channel, source, revision and update ID to identify a QA observation. The panel displays a GitHub revision when the running bundle carries it. An unknown value is shown as unavailable. Match the panel to the APK or live manifest before recording a device result. See #103.

The standalone Android smoke job verifies the GitHub artifact ID and archive SHA-256 before extraction. It records the APK SHA-256, package, target SDK and signing certificate alongside the source commit. Emulator results still cover the downloaded build. Physical acceptance and the separately signed Play bundle have their own evidence. See #468 and #103.

After a Community Offer submission loses its confirmation, **Shop → P2P → My community offers → Check previous submission** can show the status recorded for that attempt on the same Android device. The owner can also retry and recover the same listing without adding another offer, photo or creation audit. The read leaves the draft in place. Android requires a bundle with this change. Physical acceptance remains tracked in #364 and #103.

If local storage cannot be read after restart, **Check previous submission** stays available for the active session. A later successful read distinguishes a missing local attempt from an attempt the server has yet to confirm. The check never creates a new attempt or changes the draft. See #364 and #103.

A confirmed Community Offer receipt or a recovered submission retry identifies the saved offer number. **My community offers** labels the matching card **Recovered submission** for that session, even when two offers have the same title. See #364 and #103.

When a Community Offer closure response is interrupted, **Shop → P2P → My community offers** reads the current owner's history. DROPi confirms the closure only if that history records the same offer as closed. A failed read leaves the outcome unconfirmed, and the app sends no second closure request. Physical Android acceptance is tracked in #364.

When a private parcel cancellation response is interrupted, **Shop → P2P → My private parcels** checks the same account's history. DROPi confirms the cancellation when the history records the same request as cancelled. The check sends no second cancellation and leaves the parcel draft open. Physical acceptance is tracked in #362.

In **Admin → Marketplace Overview → Review P2P Community Offers**, the focused queue reloads when Android returns to the foreground. The queue hides review controls while reading, offers **Retry** if the read fails, and keeps a rejection draft only for an offer still in that queue. This change requires an Android bundle that includes it. Physical acceptance remains tracked in #364.

In **Admin → Marketplace Overview → Review P2P Community Offers**, an interrupted response to rejection can be confirmed by reading the saved rejection for the same moderator and offer. DROPi checks the recorded reason against the submitted reason before showing **Rejection recorded**. A failed or unmatched read leaves confirmation open. The app sends one decision. Physical Android acceptance is tracked in #364.

In **Shop → P2P → My community offers**, refreshing the seller's recorded history closes an open closure confirmation. After refresh, the owner can start closure again for an offer that is still eligible. The draft form and the existing uncertain-closure read-back remain available. Physical Android acceptance is tracked in #364.

In **Live Tracking**, the saved mode remains under **Recorded transport**. **Show tracking details** labels the vehicle reported with the latest position as **Vehicle in position update**. A position update does not fill an unavailable saved assignment. Physical Android acceptance is tracked in #425 and #396.

In **Shop → P2P → Private parcel**, each open pickup or delivery saved-address picker can refresh the account's list, including an empty list. **Refresh saved addresses** uses the same read as foreground return and **Retry saved addresses**, keeps the search text, and blocks application of a selection until the read settles. A changed or removed address requires a new selection. Physical Android acceptance is tracked in #362.

In **History**, signed-in Marketplace customers and merchants can pull to refresh completed and cancelled orders. The focused screen also rechecks when the app returns to the foreground. A failed refresh labels previously loaded orders and offers **Try again**. Order details and older-page actions resume after a successful refresh. An access rejection hides the retained list. A failed older page still offers **Retry older orders**. Physical Android acceptance is tracked in #103.

In **Shop → P2P → Private parcel**, an open saved-address chooser rechecks the signed-in address book when the app returns to the foreground. The search field remains available while reading or retrying. The chooser keeps the parcel draft and clears a selection invalidated by a changed or removed address. The user must select again even if a later read restores the prior address. Physical Android acceptance is tracked in #362.

In **History → Mission History**, the delivery partner can load older completed B2B missions. The server pages the current account's delivered records by recorded date and mission ID. Already loaded missions stay visible during refresh. If a refresh fails, DROPi labels the previously loaded results and offers **Try again**. A failed next page offers **Retry older missions**. An access rejection hides the retained list. Physical Android acceptance is tracked in #103.

In **Shop → P2P**, the **Offer expiry** field and the owner's history show the local time with its UTC offset. The offset is evaluated at the selected or saved instant, including daylight-saving changes. The stored deadline and the server's future-only validation remain authoritative. Physical Android acceptance is tracked in #362.

In **Cart → Check previous order**, a signed-in customer can reopen a saved Marketplace checkout on the same Android device after restarting the app. The read uses the retained account-specific attempt and takes no delivery address. It creates no order and changes no stock or merchant notice. The action distinguishes an unconfirmed attempt from an unavailable read and leaves the cart intact. Physical acceptance is tracked in #172 and #103.

The cart binds a checkout or receipt result and its **View order** action to the session that initiated it, including when a customer signs out and signs back into the same account. If the receipt read fails while offline, the action can be retried after reconnecting with the same saved attempt. See #103.

In **Cart → Place order**, retrying a Marketplace checkout after a lost response can recover the same saved order. The client keeps the attempt ID for the signed-in customer. If the cart or address changed after the first request, DROPi confirms the earlier order and leaves the edited cart available. Retrying adds no second stock change, order or merchant notice. Compatible Android and physical acceptance are tracked in #172 and #103.

Tapping a new Marketplace status push on Android opens the saved order for the intended C1 customer or merchant after their session is restored. The notification matches the signed-in recipient and role, and the details still use the server's participant access check. Earlier pushes without a recipient still open the app normally. Physical acceptance with an authorized device remains tracked in #173.

In **Store → Order Queue → In delivery**, merchants can find their accepted, in-delivery and fallback Marketplace orders and open the existing details and Verified History. **Preparation** remains the default queue. The delivery view has its own cursor and account scope. Existing Android builds need an updated client to use this view. Physical acceptance remains tracked in #103.

In **History → View order**, a merchant can reopen a completed or cancelled Marketplace order from their own history and see its verified transitions. Closed orders list the recorded items without preparation instructions. This Android navigation requires a bundle with the update. Physical acceptance remains tracked in #103.

In **Store → Order Queue → Order details → Verified History**, merchants can see recorded transitions for their own Marketplace orders. The screen refreshes the history after a transition, on return and on request. A failed history read can be retried independently. The Android screen requires a bundle with this update. Physical acceptance remains tracked in #103.

In **Mission Radar → Proof of Delivery → Record proof & complete delivery**, the assigned active, verified courier can retry a matching proof after a response is lost. DROPi returns the existing proof ID and completes the screen without recording another delivery, audit or notice. Conflicting proof details prompt review of the saved proof. Physical acceptance remains tracked in #103.

In **Mission Radar → Confirm pickup & start delivery**, an active, verified courier can repeat their start request while the assigned order is IN_EXECUTION. DROPi returns the saved state without recording a second pickup, audit entry or participant notice. A completed order cannot be reopened by a late retry. Physical acceptance remains tracked in #103.

In **Mission Radar → Accept Voluntarily**, the same active, verified courier can repeat an acceptance while their order remains ACCEPTED. DROPi returns the saved assignment so the app refreshes the available and assigned lists. The retry adds no assignment event, audit entry or participant notice. Physical acceptance remains tracked in #103.

In the courier **Active Deliveries** tab, assigned Marketplace order status and its recorded vehicle are read from one committed database snapshot. A concurrent change appears on the next refresh. The existing Android client uses the same response. Physical acceptance remains tracked in #425.

Marketplace order lists and details read the recorded order status, parties and transport assignment from the same committed database snapshot. A concurrent change appears on the next refresh. The existing Android client uses the same responses. Physical acceptance remains tracked in #425.

In **Admin → Marketplace Overview → Review P2P Community Offers**, an uncertain approval triggers a private read for the same reviewer. The editor confirms the recorded approval if the offer is still approved and unexpired. The app does not resubmit the decision. This recovery requires an updated Android bundle. Physical acceptance is tracked in #364.

In **Profile → Saved addresses**, retrying an edit after a lost response confirms the saved address when the label, street and GPS point match the request. The server does not write the address again. A different newer edit still requires a fresh review. Compatible clients already send the reviewed address. Physical Android acceptance is tracked in #362.

The merchant **Store** tab keeps the order queue and adds **Manage store**. It opens the existing store dashboard, including **Store Setup**, **Manage Products** and **Customer Reviews**. A failed store read offers retry. **Create Store** follows a successful read confirming the signed-in merchant has no store. This requires an Android bundle with the navigation change. Physical acceptance is tracked in #71.

In **Store → Store Setup**, a merchant can clear **Contact Phone** or **Store Address** and save. Existing orders keep their saved pickup address. This change requires an Android bundle with the updated form. Physical Android acceptance is tracked in #71.

**Store → Reviews** shows the recorded store-wide review total, mean and rating distribution with stable pages. The Android screen requires a bundle with this update. The endpoint keeps each page and its summary in one committed read. Physical Android acceptance is tracked in #71.

In **Admin → Marketplace Overview → Review P2P Community Offers**, retrying a rejection with the same reviewer and trimmed reason confirms the recorded decision. The timestamp and domain audit stay as recorded. A different reviewer or reason still gets a refresh conflict. Physical Android acceptance is tracked in #364.

In **Marketplace → Product details**, the listing, delivery badges and reviews come from the same committed database snapshot. A concurrent edit is reflected on a later read. The existing Android client uses the same response. Physical Android acceptance is tracked in #71.

**Admin → Marketplace Overview → Review Stores** opens the read-only, administrator-scoped directory with the recorded Pending, Active, Suspended and Closed statuses. The Android screen requires a bundle that includes this route. Store decisions and physical Android acceptance remain separate in #71.

In **Store → Add New Product → Save as Draft**, drafts created during a store move use the committed operating zone. The server waits for the move before reading the zone and rejects a conflicting explicit zone from an older client. Physical Android acceptance is tracked in #71.

In **Store → Store Setup → Save Changes**, changing the store zone saves the store and catalogue together. A failed product write keeps the former zone and listings. A successful move sends published products back to review and preserves drafts. Physical Android acceptance is tracked in #71.

In **Store → Store Setup**, simultaneous first-store submissions from the same merchant save one store pending review. The second request directs the merchant to reopen the saved store. Creation still requires an active merchant and the existing approval step. Physical Android acceptance is tracked in #71.

In **Admin → Marketplace Overview → Review P2P Community Offers**, the server requires a nonblank reason to reject a pending offer. A rejected request without a reason leaves the offer in the queue. A valid rejection stores the same trimmed reason on the offer and its decision audit. Physical Android acceptance is tracked in #364.

In **Cart → Place order**, a cart with several recorded currencies names an item per currency and asks the customer to keep one currency per order. The Android cart displays the server message even when it submitted prices before one item changed currencies. A price change that leaves one currency still prompts price review. Rejected requests preserve the cart, inventory and order records. Physical acceptance remains tracked in #362 and #103.

In **Marketplace → Product details → View store**, product reads return the published listing fields, including price, stock and images. The moderation note, reviewer, timestamp and revision are available in authorized merchant and moderator views. The existing Android client uses the public listing fields. Physical acceptance remains tracked in #71.

In **Store → Order Queue**, an active merchant retrying **Validate Order** or **Start Preparation** on their own order confirms the saved status while it still matches the request. The retry adds no second customer notice or audit entry. The existing transition rules preserve a later status. Physical Android acceptance is tracked in #103.

In **Store → Order Queue → Mark as Ready (Colet)**, a merchant retry of an already READY Marketplace order confirms the saved status. It generates no second transition audit, customer notice or courier alert. If the order has since been accepted, the existing transition rules preserve its current status. Physical Android acceptance is tracked in #103.

In **My Deliveries → Order details → Cancel Order**, an active customer repeating cancellation on their own already-cancelled Marketplace order gets the saved status. The Android order details can refresh after an uncertain response. The retry writes no second transition, reason, audit or participant notice. Physical Android acceptance is tracked in #103.

In **Cart → Place order**, a store that no longer accepts DROPi orders prompts the customer to choose another store in Marketplace. If the store is unavailable in the cart's zone, the message asks the customer to browse and add products again for their zone. Rejected requests preserve the cart and write no order, inventory update or merchant notification. Physical Android acceptance is tracked in #71 and #103.

In **Cart → Place order**, a withdrawn or sold-out Marketplace item prompts the customer to remove unavailable items. If an eligible item still has some stock, the checkout message shows the quantity the customer can request. The cart stays open for correction. Rejected requests create no order, inventory update or merchant notification. Physical Android acceptance is tracked in #71 and #103.

In **Admin → Product Moderation**, a manual rejection requires a nonblank reason in the server request. An omitted or whitespace-only reason preserves the previous status and review revision. The merchant can read the saved reason in the existing rejected product details. Physical Android acceptance is tracked in #71.

In **Merchant → Products → Product Details → Submit for Review**, a product enters the review queue in the same transaction that records the merchant's submission in the Marketplace audit log. If the event cannot be saved, the product keeps its previous state and the merchant can retry. Concurrent submissions for one draft create one queue entry and one event. Physical Android acceptance is tracked in #71.

In **Merchant → Products → Product Details → Delete Product**, a merchant deactivates their own listing and records the change in the Marketplace audit log in the same transaction. The listing and its photo leave public discovery, while the owner retains the draft and photo. Retrying an already completed withdrawal does not add another event. Physical Android acceptance is tracked in #71.

In **Marketplace Overview → Review Pending Products**, the server accepts approval only while the product is awaiting review. Older Android requests use the same state check. Concurrent approval attempts for one pending product produce one decision and one audit event. Physical Android acceptance is tracked in #71.

In **Profile → Saved addresses** and the saved address chooser for private parcels, a missing or invalid historical GPS point leaves the label and address available. The personal account can save a replacement point. A newer valid point saved by another session still blocks a stale edit or removal. Physical Android acceptance is tracked in #362.

In **Shop → P2P → My private parcels**, historical addresses remain readable when a stored GPS pair is incomplete or invalid. Each endpoint gets its own validation. A valid point still appears at the other endpoint. The direct personal session remains required to receive saved coordinates. Physical acceptance is tracked in #362.

In **Marketplace → Community offers**, the list, total, offer detail and public photo require a recorded category from the existing Marketplace policy. Older approved offers without an eligible category remain visible to the seller in their history, with authorized photo previews. Physical acceptance remains tracked in #364.

In **Store → Manage Products**, the list and the total for the selected filter come from the same committed database snapshot. Products updated in the same second follow a stable newest-ID-first order. Refresh shows any later status changes. The existing Android client uses the same response. Physical acceptance remains tracked in #71.

Marketplace moderation rejects a product with an invalid recorded shipping weight before approval. The public catalogue, product details and product photos require a positive weight and a valid recorded price and currency. Merchants and moderators keep their authorized previews. The installed Android client uses these responses. Physical acceptance remains tracked in #71.

Public **Community offers** reads use one committed database snapshot for the page and its total. A withdrawal after the page starts is reflected on the next read. The page and the food disclosure revision use the same expiry cutoff. The installed Android client uses the existing response. Physical acceptance remains tracked in #364.

Marketplace order history and details mark a non-positive recorded commercial total as unavailable. The merchant and C1 analyst totals by currency count those records as unverifiable without removing them from the order lifecycle. The existing Android client uses these response fields. Physical acceptance remains tracked in #362 and #103.

Marketplace order lists, order details and courier cards use the recorded profile name. If the merchant name is blank, the existing merchant reference is displayed. An absent courier name is omitted. The order and mission read paths no longer select email addresses for labels. The existing Android client reads the same response fields. Physical acceptance remains tracked in #103.

In **History**, compatible Android builds let customers and merchants load older completed and cancelled Marketplace orders. A failed next page leaves the current rows on screen with **Retry older orders**. The account-scoped history continues from the saved timestamp and order ID. Older builds still load the first page. Standalone distribution and physical acceptance remain tracked in #103.

In **Cart → Place order**, Marketplace checkout checks each recorded item weight and rejects a package that exceeds the order weight field before stock or order writes. The cart explains the rejection on the installed Android client. The order retains exact recorded line weights. A positive total below the package field's precision is saved as unavailable. Physical acceptance remains tracked in #103.

In **Marketplace → Community offers**, an approved fixed-price offer with a missing or invalid amount or an unsupported currency stays out of public lists and details. Its gallery stays available to the seller and moderator, and the offer cannot generate a new buyer reading receipt. Older receipts remain available to their buyer. The installed Android app uses the same public endpoint. Physical acceptance remains tracked in #362 and #364.

In **Marketplace** and **View store**, products available for DROPi checkout come from stores that sell inside DROPi. External partner storefront information remains accessible in its zone. The server blocks creation, submission and approval of Marketplace products for external stores, and older product entries and their photos stay out of public discovery. Existing Android product and storefront screens use these responses. Physical acceptance remains tracked in #71.

In **Marketplace → Product details → View store**, public storefront reads return the information used to display the active store in the selected zone. Private merchant settings stay in the merchant area. Store names, branding, the public address and recorded reputation statistics continue to display in the installed Android client. Physical acceptance remains tracked in #71.

In **Cart → Place order**, Marketplace checkout calculates the total in whole minor units from the recorded unit prices. If the total exceeds what one order can store, the customer gets a message to reduce quantities or remove an item. Inventory, orders, audits and merchant notices stay unchanged on rejection. The existing Android client displays the message. Physical acceptance remains tracked in #362 and #103.

Commercial Marketplace listings require a positive price representable with two decimals and a supported fiat currency. Merchant edits validate the amount for existing and current clients. Moderation checks the stored price, and public product lists and details return only eligible prices. Checkout rechecks recorded amounts and currencies before saving an order or reducing stock. The existing Android client uses these responses. Physical acceptance remains tracked in #71 and #103.

New Marketplace orders save the store's recorded physical address as the pickup stop. If that field is missing or blank, order details can display **Pickup from: Unavailable**. The store name remains in the merchant field. An address saved on an order stays with that order after the store edits its address. Android uses the existing response fields. Physical acceptance remains in #103, and authoritative fixed coordinates remain in #426.

In **Marketplace** and **View store**, a failed or paused catalogue request offers **Retry products**. Product totals and empty states follow successful reads. Community offers in Marketplace and verified store details have their own load states. A failed storefront lookup offers **Retry store**. The production API explicitly reports database unavailability. The Android screens require an updated JavaScript bundle, and physical acceptance remains in #71 and #103.

In **Marketplace** and the public store catalogue, each refresh reads eligible products and the matching total from the same database snapshot. Products with equal order counts follow a stable order by product ID. A later refresh reflects stock changes. Physical Android acceptance is tracked in #103.

In **Merchant → B2B Orders**, refresh reads the filtered page and its total from one database snapshot. Orders created in the same second use the recorded ID to keep the newest-first order stable. Physical Android acceptance is tracked with #103.

Community Offer moderation checks the stored amount and supported fiat currency of a pending fixed-price offer before approval. An incomplete price leaves the offer pending and absent from Marketplace. A valid amount and currency are published as stored. Physical Android acceptance remains open in #362 and #364.

Live Tracking accepts a pilot position only when both GPS coordinates are finite numbers in range. Missing or blank coordinates leave the viewer waiting for a measured position or showing the last valid observation. This applies to Marketplace and B2B. Fixed mission points, the map and physical Android acceptance remain open in #396/#426.

In **Admin → Marketplace Overview → Review P2P Community Offers**, the approval transaction checks and locks the current listing and its referenced photos before recording the decision. A missing attachment leaves the offer pending and keeps it out of Marketplace discovery. Physical Android acceptance is tracked in #364.

In **Merchant → B2B Orders** and **Active → B2B Logistics**, assigning the courier preserves a recorded transport mode and leaves an unknown mode unavailable. The delivery preference remains available as a request. The Android screens and status webhooks use the recorded value. Physical Android acceptance is tracked in #425.

In **Profile → Display currency**, saving confirms the preference recorded by the current request even when two signed-in sessions save at once. Reopening the settings reads the latest saved preference. Existing Android builds use the same account-only API. Physical Android acceptance and reference FX remain open in #362.

In **Marketplace → Community offers**, the public photo route serves only the recorded gallery photos belonging to the seller of an approved, unexpired offer. Removing a gallery reference keeps that photo private on the next request. The seller and moderator retain authorized previews of valid attachments. The existing Android client uses this route. Physical Android acceptance is tracked in #364.

In **Admin → System Monitoring → Push Notifications**, FCM Status reflects the configuration selected by the running push transport. The admin test reports provider acceptance and directs the tester to check the device for receipt. The existing Android client uses both responses. Physical push receipt remains open in #76 and #114.

In **Notifications → Notification Preferences → Push Notifications → Verification**, the server applies the saved setting to routine role and document decision pushes. The existing operational-verification suspension alert is still sent through its existing path. The current APK already saves this preference. Physical push receipt is tracked separately in #76.

In **Notifications → Notification Preferences → In-App Notifications**, the server applies the account’s saved choices to new notices, including bulk notices. Previously received notices remain in the inbox, and security notices retain their existing exception. This works with existing APK preference and inbox calls. Physical Android acceptance is tracked in #76.

In **Notifications**, a Marketplace order notice with a saved order ID offers **View order** to the customer or merchant. The link opens that role’s existing order screen, which verifies access to the order. The notice itself retains its mark-as-read action. Physical Android acceptance is tracked in #103.

In **Notifications**, either entry point can load older notifications for the signed-in account after the first page. A failed next page leaves the current rows on screen with a retry. The server continues from the position in timestamp and ID order even when new notifications arrive, and earlier clients can still request pages by offset. Physical Android acceptance is tracked in #76 and #103.

In **Notifications → Notification Preferences**, switches display the signed-in account’s saved settings. An unavailable read offers a retry, and a save whose response was lost refreshes the stored value. The server serializes first saves to preserve concurrent changes to different switches. Older clients keep their existing preference calls. Physical acceptance and receipt of a real push remain tracked in #76.

In **Notifications**, the tab and the separate screen load the same inbox for the signed-in account. A failed read offers retry. An empty inbox is shown after a successful read. The unread badge and read actions use the same account, and earlier clients can still use their existing notification calls. Authenticated physical acceptance remains in #103.

In **History → Mission History**, the delivery partner sees completed B2B deliveries for the signed-in account. A failed read offers a retry and only a successful empty read shows no completed missions. Recorded pickup and delivery timestamps determine duration. A missing completion date or invalid duration is explicit, and the screen omits unrecorded distance. The former APK query and fields remain compatible. Authenticated physical acceptance remains in #103.

In Marketplace order details, the customer and merchant see the stored pickup and destination separately. The screen labels an unrecorded stop or total package weight as unavailable. Both views keep their existing order access and transition rules. Authenticated physical acceptance remains in #103.

In **Active → B2B Logistics → Mission Details**, the assigned delivery partner can read the stored route and package weight while the vehicle assignment is unavailable. The card and details flag missing weight, and the details flag unrecorded stops, distance and transit estimates. Vehicle-dependent actions still require the existing assignment. Authenticated physical acceptance remains in #431.

In **Mission Radar → Marketplace — READY**, compatible Android builds distinguish missing parcel weight, delivery estimates and route stops. Positive measurements and recorded stop text remain visible. Authenticated physical acceptance is tracked in #103.

In **Active → Active Deliveries**, Marketplace and B2B route cards show **Unavailable** when a stored pickup or destination has only whitespace. The server trims the displayed stop text, and B2B mission details read the same normalized stops. Physical Android acceptance is tracked in #431.

In **Profile → Saved addresses**, compatible Android builds check the saved address and GPS point before applying an edit or confirmed removal. If the record changed, the app refreshes the list and asks for a fresh review. The address remains private to its existing account scope. Standalone and physical acceptance are tracked in #362.

In **Shop → P2P → Private parcel**, the saved-address picker confirms the label, street and GPS point selected for a draft endpoint. A refreshed entry with changed details or an entry that was removed must be selected again. Standalone and physical acceptance are tracked in #362.

In **Admin → Product Moderation**, compatible clients submit the saved review revision with each decision. A catalogue change or a new submission makes an older decision return a conflict and refresh the queue, even when both versions show Pending. Previously installed clients keep their existing API contract. Standalone and physical acceptance are tracked in #71.

In **Admin → Product Moderation**, Pending, Approved and Rejected load the recorded status and matching count with pagination. A failed read offers a retry. The screen refreshes after a decision and compatible clients can only change a product while its current status is pending. Android release and physical evidence are tracked in #71.

In **Admin → Product Moderation**, a manual approval or rejection saves the product state and its decision audit together. If the audit write fails, the product keeps its previous state and the moderator can retry. The audit identifies the moderator, product and status change. Physical Android acceptance is tracked in #71.

In **Merchant → Products → Rejected**, an active store owner can correct the listing and its primary photo before resubmitting the same product. The price keeps its recorded currency. The prior rejection remains visible until a successful resubmission moves the product into the moderation queue. Buyer visibility still requires approval. Physical Android acceptance is tracked in #71.

In **Merchant → Products**, an active store owner can add, replace or remove a primary photo from a draft. The photo is stored in the existing DROPi media store and normalized without device metadata. The moderation queue previews the saved photo. Buyers can view it when the product is available in the requested Marketplace zone. Physical Android acceptance is tracked in #71.

In **Merchant → Products**, an active store owner can open a draft and edit its parcel measurements. Saving refreshes the product and catalogue delivery checks. Clearing the three sides removes the saved dimensions. The edit and submission use the same product lock, so moderation uses the recorded measurements. Physical Android acceptance is tracked in #71.

In **Merchant → Products**, the server saves a new draft and its delivery badges together. A failed badge write rolls back the draft or edit. Concurrent parcel edits use the latest saved measurements. The Android screen, moderation rules and delivery assignment gates use the existing paths. Physical account acceptance remains open in #71 and #362.

In **Merchant → Products**, a failed or paused catalogue read displays a retry. The list and count are scoped to the signed-in account. Empty filters have their own message, and pull-to-refresh reads the selected filter. Recent products on **Merchant Dashboard** use each product’s saved currency. Physical Android acceptance remains open in #71 and #362.

In **Merchant → Products**, entering or reopening a product shows the catalogue check for drone parcel size and weight. Missing measurements are explicit. The saved package inputs and the merchant preview use the same limits, and the server rejects invalid measured sides. Delivery availability is checked separately for each order. Physical Android acceptance is tracked with #71.

In **Merchant → Products**, a saved draft can be opened and submitted through the existing moderation route. Details reload the recorded status and keep the original price and currency. Only the owner of an active store can submit. Concurrent requests for a draft produce one moderation decision. Physical Android acceptance is tracked in #176 and #362.

In **Merchant → Products → New Product**, compatible clients require a price currency. PHP, EUR, USD and RON are saved with the exact two-decimal amount. Older standalone builds that label their price RON still use the compatible create request. Currency conversion and physical Android acceptance remain open in #362.

In **Mission Radar**, the available and assigned Marketplace feeds report loading, unavailable and empty states independently. Each unavailable feed offers a retry. The READY API reports a database outage as unavailable. Authenticated physical Android acceptance is tracked in #103.

In **Analytics → Completed order totals**, the C1 analyst sees completed Marketplace amounts grouped by recorded currency. Orders with missing or inconsistent currency evidence are counted separately. The existing permission check applies. Physical Android acceptance is tracked in #362.

In **Merchant Dashboard → Completed order totals**, completed Marketplace amounts are grouped by their stored currency. Orders with no verifiable amount or currency are counted separately. The C1 operations dashboard has a separate summary. Physical Android acceptance is tracked in #362.

Marketplace checkout saves the catalogue currency on each new order line and rejects a cart whose products do not share a recorded currency. Compatible Android order details, active orders, the merchant queue and History use the saved currency and show an unavailable total for historical orders without currency evidence. #362 conversion and physical acceptance remain open.

In Marketplace **Cart → Place order**, a client that submits the displayed product prices and currencies receives a conflict if the catalogue has changed. A compatible Cart refreshes the prices and waits for a new tap. The existing standalone APK still uses the compatible request without price confirmation. Physical Android acceptance is tracked in #103.

In Marketplace **Cart → Place order**, checkout reads the active store and product catalogue inside the same transaction that saves the order, inventory and audit. If a concurrent catalogue edit commits first, checkout uses the updated catalogue values and rechecks product availability. Authenticated physical Android acceptance remains open in #103.

In Marketplace **Cart → Place order**, repeated lines for a product are saved as one line with the combined quantity. The stock and the product’s order count update once per product, with stock writes taking product locks in a consistent order across carts. Authenticated physical Android acceptance remains open in #103.

In **Mission Radar**, Marketplace READY orders use recorded creation time and assigned orders use recorded update time. The order ID breaks ties in both feeds before their row limit, keeping the display consistent on refresh. Authenticated physical Android acceptance remains open in #103.

In Marketplace **Store → Order Queue**, confirming READY returns the saved status even if the courier notification lookup fails after commit. Eligible couriers can still find the order in **Mission Radar**. Delivery of a push and authenticated physical Android acceptance remain open in #103.

Live Tracking checks the persisted login session before admitting a new connection. After logout, reconnecting requires a fresh sign-in. Each sign-in produces a distinct token, including sign-ins within the same second. Open streams recheck the session on their existing 30-second heartbeat. Viewers and broadcasters disconnect when that session ends or the account is inactive. Authenticated physical Android acceptance remains open in #396.

Live Tracking limits access to recorded Marketplace delivery stops to the customer, merchant or assigned courier in the corresponding role on the active order. Governed map coordinates and physical Android acceptance remain open in #426.

An owner retry of the same private-parcel cancellation confirms the stored cancelled state. The conditional write and its cancellation audit commit together. If the audit write fails, the request stays initiated and the owner can retry. Private parcel history can refresh after an uncertain response. Authorized physical Android acceptance remains open.

Community Offer approval checks that the buyer-visible photos exist in DROPi storage for the same offer and seller. A pending listing with missing or external-only photos can still be rejected. The existing moderator app displays the approval failure and leaves the decision pending. Approval and rejection commit together with their decision audit. If the audit write fails, the offer stays pending and the existing moderator screen asks for a refresh. Physical acceptance remains tracked in #364.

Community Offer submission enforces the existing three-active-offer limit inside the seller transaction. A concurrent submission at the last available slot can save one pending offer. Other drafts receive the limit message and stay available for editing. Android physical acceptance remains in #364.

Community Offer photo requests check the current status and expiry on every reload. Public and protected preview responses now prohibit HTTP caching, so new responses cannot be reused after a seller closes the offer. The existing Android client requests these previews without its image cache. Physical acceptance remains tracked in #364.

The [#572 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/572#issuecomment-7632317758) verifies new Community Offer photo normalization on Railway at `bc25f1b` and the separate development OTA. The installed internal APK already uses its submission API. Authenticated physical acceptance remains open.

The [#571 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/571#issuecomment-7631217990) verifies metadata-free Community Offer previews on Railway at `d90de4a` and the separate development OTA. The installed internal APK already uses this photo route. Authenticated physical acceptance remains open.

The [#570 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/570#issuecomment-7629139330) verifies the grouped APK at `5ad11d9`, the Android 11 guest emulator on that APK, Railway and the development OTA. The installed APK includes both the Live Tracking stops refresh and the saved parcel point warnings. Authenticated physical acceptance remains open.

The [#565 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/565#issuecomment-7621730334) verifies the seller food declaration history on Railway at `f5b5bdd` and the separate Android development OTA. The standalone APK at `8408ba9` precedes that change.

The [#564 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/564#issuecomment-7621297252) verifies the grouped internal APK at `8408ba9`, the successful Android 11 guest emulator retry and the development OTA. The app uses the compatible Railway backend at `9b667ef`. Authenticated physical acceptance remains open.

The [#563 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/563#issuecomment-7619143179) verifies Railway at `9b667ef` and the separate development OTA. That change asks for confirmation before replacing or removing a draft GPS point. The standalone APK at `3390013` precedes it.

The [#562 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/562#issuecomment-7618248598) verifies the grouped internal APK at `3390013`, its Android 11 guest emulator test, the equivalent development OTA and the same Railway revision. The APK embeds the Marketplace and B2B recorded transport changes. Authenticated physical acceptance remains open.

The [#561 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/561#issuecomment-7617088615) verifies the recorded B2B mode on Railway at `9421f5e` and the separate Android development update. The prior standalone APK `8fc08fc` predates that change.

The [#560 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/560#issuecomment-7616341401) verifies the grouped standalone APK at `8fc08fc`, its Android 11 guest emulator smoke, the separate EAS development update and the same Railway revision. That APK embeds the private parcel point reuse and the seller photo gallery. Physical acceptance with authorized roles remains open.

The [#559 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/559#issuecomment-7614892206) verifies the seller photo gallery on the Android development channel and Railway at `a027ab0`. The standalone `3a48e64` APK precedes the gallery.

The [#558 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/558#issuecomment-7614056697) verifies the grouped standalone APK at `3a48e64`, its exact Android 11 emulator smoke, the separate development OTA, and the same Railway revision. The APK embeds both private parcel history refresh and the primary photo label in moderation. Authenticated physical acceptance remains open.

The [#557 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/557#issuecomment-7612572006) verifies the private parcel history update on Railway at `b476be2` and the separate Android development OTA. The installed owner APK at `c9fd99e` predates the change.

The [grouped #554–#555 delivery record](https://github.com/caliofmarian-ai/dropi-mobile/pull/555#issuecomment-7611633410) verifies the standalone APK at `c9fd99e`, its exact Android 11 x86-64 emulator smoke, the Railway revision and the separate development OTA. The APK embeds both Community Offer changes. Authenticated physical acceptance remains open. The [mobile release guide](../docs/MOBILE_FIRST_SETUP.md) describes how to match the delivered APK with the emulator evidence.

The [#554 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/554#issuecomment-7610077760) verifies Railway at `00bc919` and the Android development OTA on runtime `1.0.3`. The standalone owner APK at `dea123a` precedes the seller history change.

The [#553 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/553#issuecomment-7609246971) verifies Railway and the standalone owner APK at `dea123a`, including #552 and #553, the Android 11 x86-64 emulator smoke and the development OTA for runtime `1.0.3`. Authenticated physical acceptance remains open.

The [#552 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/552#issuecomment-7607908315) verifies Railway at `13661a7` and an Android development OTA for runtime `1.0.3`. The standalone owner APK at `abd5c43` predates the Active Deliveries refresh.

The [#551 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/551#issuecomment-7607192165) verifies the owner APK at `abd5c43` with both #550 and #551, its exact Android 11 x86-64 emulator smoke, and the development OTA for runtime `1.0.3`. Railway remained on compatible revision `2ebbecb`. Authenticated physical acceptance remains open.

The [#550 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/550#issuecomment-7605535011) verifies Railway and the development OTA at `2ebbecb`. The owner APK at `cf0186d` uses its embedded bundle.

The [#549 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/549#issuecomment-7604628022) verifies the grouped #548 and #549 owner APK at `cf0186d`, the matching Railway revision and the development OTA. The exact APK passed guest navigation on Android 11. Authenticated physical acceptance remains open.

The [#548 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/548#issuecomment-7603089507) verifies Railway and the development OTA at `6c4e015`. The owner APK at `926696d` uses its embedded bundle.

The [#547 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/547#issuecomment-7602085063) verifies the grouped #546 and #547 standalone Android APK at `926696d`, the matching Railway revision and the development OTA. The [exact APK passed guest navigation on Android 11](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48658060390). Authenticated physical acceptance remains open.

The [#546 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/546#issuecomment-7600632398) verifies recorded B2B delivery times on Railway revision `f770ae5e0a8e8c40138d9ded8b2dcdf2203853b5` and the development OTA for runtime `1.0.3`. At that checkpoint, the owner standalone APK still predated the change.

The [#545 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/545#issuecomment-7600269465) verifies the grouped #544 and #545 standalone APK on revision `607e9f87d012d6fc3fe34cd06e515da8f4e45f1d`. The [Android 11 emulator test](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48645229517) covered cold start and guest navigation on the exact APK. Railway and the development OTA reached the same revision. Authenticated physical acceptance remains open.

The [#544 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/544#issuecomment-7598330382) verifies private B2B delivery stops on Railway revision `8eaa412da66532f191dc97d8a47a01f00d49f7cf` and the development OTA for runtime `1.0.3`. The earlier owner APK uses its embedded bundle.

The [#543 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/543#issuecomment-7597199097) verifies the approved Community Offer panel and #542's recorded B2B mission statuses in the [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48618323994) for `2d45c0ebcc795624a8b27f0609f8bb2581ca7c41`. This revision reached Railway and development OTA. Installation and guest navigation passed on the [Android 11 emulator](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48622600797). Authenticated physical acceptance remains open.

The [#541 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/541#issuecomment-7594270027) verifies saved private GPS points on main and Railway at `a8b0e19f05dc6fd19ed9d48f43104fe00aa921e9`. The [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48597121129) passed guest navigation on the [Android 11 emulator](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48601539975). Authenticated physical GPS acceptance remains open.

The [#540 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/540#issuecomment-7593009652) verifies recorded Marketplace stops on main and Railway at `f93e0ca4525eae9e0e8478ee97e6139974a636db`. The [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48589104975) passed guest navigation on the [Android 11 emulator](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48593429266). Authenticated physical acceptance of the stops remains open.

The [#539 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/539#issuecomment-7591880098) verifies the private account address book on main and Railway at `0cbd469a788fa2a5ebdb524a0be58dcd6f9d9aae`. The [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48582241266) passed guest navigation on the [Android 11 emulator](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48585209120). Authenticated physical acceptance of the address book remains open.

The #538 private parcel location change reached main at `b3370006c86c1e991024eaddd57e5ace401cfe36` and Railway deployment `63034e01-230c-4578-b3af-6e985e160688`. The [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48571219926) passed guest navigation and recovery in its [Android 11 emulator run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48575049545). The [release checkpoint](https://github.com/caliofmarian-ai/dropi-mobile/pull/538#issuecomment-7590425341) records Android publication and the remaining physical location acceptance.

The #537 account display currency change reached main at `c3c97adc765db3a54d8c43528d5497a74fe438b0` and Railway deployment `a869c67c-1f61-48c2-8ce5-a700a31256b5`. The [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48558246178) passed its [Android 11 emulator test](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48561741341), including the visible currency selector in guest registration. The [release checkpoint](https://github.com/caliofmarian-ai/dropi-mobile/pull/537#issuecomment-7588418156) distinguishes the APK, the development OTA and the pending authenticated physical acceptance.

The #517 fixed-price Community Offers change reached main at `ab246d245dd6437354d538ecad6402594a5796aa` and Railway deployment `6dfa2e11-4b32-450c-ab23-4f960632904e`. The [standalone Android APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48542392750) passed the [Android 11 emulator smoke](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48545357393) for guest navigation and local demo restoration. The [release checkpoint](https://github.com/caliofmarian-ai/dropi-mobile/pull/517#issuecomment-7586015371) records its SHA-256 and separates physical acceptance from the development OTA.

The #515 Marketplace courier GPS update reached main at `cab3ded0ba7f3a25a7ca4ebb197596b41172a035` and Railway deployment `a3540efb-9cf2-4d45-b67d-cc192a197461`. The [standalone APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48537013539) had SHA-256 `60231d794b545352d604504f95bb1b31a9518defe8bd0a7474cdcfb889a89fef`. The [Android 11 emulator run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48539543812) passed guest entry, navigation and demo restoration on that binary. The [release checkpoint](https://github.com/caliofmarian-ai/dropi-mobile/pull/515#issuecomment-7585095794) records the development OTA and the pending authenticated GPS acceptance on a physical Android device.

The #518 B2B update reached main at `4bc9014cb6be8eba01261f1e798a3e25c90fae88` and Railway deployment `5f546668-fec1-419e-b6a4-3448d1a30088`. The [standalone APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48527241692) had SHA-256 `5fecd388c53f2d904f705aaa4b694c4b22a43a16f088af6df32f49e925bf7c75`. The [Android 11 emulator run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48530286305) installed the exact binary and passed guest navigation and local demo restoration. The [release checkpoint](https://github.com/caliofmarian-ai/dropi-mobile/pull/518#issuecomment-7583762235) records separate development OTA evidence and the remaining physical B2B acceptance.

The #511 source was integrated at `270f57b10342d85853fe578e78f171217b0b76b7` with 15 applicable PR checks. Its first APK failed guest navigation in run `48519698805`. The #536 correction reached `96a119f44f43133430c82d1177ca305836ae0f6b` and Railway deployment `fce7c30a-d099-490f-8206-535ff3a4e223`. The replacement [standalone APK](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48521958520) has SHA-256 `40ed17f5c1debe27c3f5cc9e0d9f047f8100af8535ae85740ac594f55138bb50`. The [Android 11 emulator run](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/48524491179) passed guest registration and recovery navigation, Android Back and local demo restoration. The standalone embeds its bundle. EAS development group `3cf9b44b-b22d-4ed5-81de-ab79b9782eb0` is separate. Authenticated physical acceptance remains open.

The [#514 release record](https://github.com/caliofmarian-ai/dropi-mobile/pull/514#issuecomment-7580859179) verifies main and Railway at `fb3c8a9621508a6d630463300dfa9f600926d866`, and the standalone APK from build `48507507675` with Android 11 smoke run `48510252288`. That APK contains the Live Tracking freshness and retry changes. It uses its embedded bundle, separately from the development OTA for runtime `1.0.3`. Physical acceptance of the authenticated tracking flow remains open.

Verified on 2026-12-10: `408f703459aacfaa7ead9b6f86dfd7ed3e4714cc` was the main revision and the successful Railway production deployment (`a37c6d00-965c-42fa-88d4-b8332d9e2740`). The public health endpoint returned HTTP 200. This revision includes the Android cold-start correction (#534) and buyer food reading receipts (#535).

The [owner APK build](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47388346307) embeds this revision. The APK SHA-256 `a49932a49a59848cfaf9f6faa7050580fc2f894f65488a7e0d14c1c245e57d65` matches the [Android 11 emulator evidence](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47391450758) for registration navigation, cold guest entry and local demo restoration. The [OTA](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47387935747) was published to EAS `development`, runtime `1.0.3`, group `644688ef-027e-44b4-851e-905c2aa62428`. The standalone manifest has no `development` channel header. Physical acceptance of the authenticated flows remains open.

The [signed Android App Bundle build](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/47338541635) verified the Expo-managed signer and a target SDK 36, 16 KB-aligned bundle from the earlier `8a87f87e` revision (version code 16). Current release and Play Console evidence remain open. The public privacy page still requires the approved contact address (`DROPI_PRIVACY_CONTACT_EMAIL`).

Verified release baseline on 2026-11-30: `5921203b7d1475bb088b01ca57f34a4bef73d573` is the #508 commit on `main` and the revision of successful Railway deployment `275fcc87-f31c-411f-8abc-7f9828b0a4e9`. The public `/api/health` returned HTTP 200. PR #509 restored `pnpm test` on this baseline.

The standalone owner Android APK from [run 46332749053](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/46332749053) contains the embedded JavaScript bundle for this revision. Its manifest uses the EAS project update URL and does not configure a `development` channel header. The [development OTA run 46332708629](https://github.com/caliofmarian-ai/dropi-mobile/actions/runs/46332708629) published EAS update group `3d5d6338-35ff-42d4-8e0c-77deb80865f5` for runtime `1.0.3` on `development`. Owner device acceptance for Logistics remains open in #468.

Passenger Mobility integration checkpoint:

`0147e9e1d79d8e33b9b1fd55003877f426eda6e2`

This SHA contains merged PR #478, which establishes C1 Passenger Mobility as planning canon, preserves it as visible-but-locked until scoped authorization, and adds the versioned legal-source registry, traceability matrix, blockers, UX specification and implementation plan. It adds no live ride, booking, dispatch, payment or passenger-data runtime.

The preceding Cooperative Hub owner-approval checkpoint was `f086f3dfad735c1d4cc146a39ec72ae1c95ce7b6` through merged PR #479. Cooperative Hub remains planning-only and implementation-gated.

The prior 2026-09-12 canonical audit boundary was `3eba39af8e3d6e8ab5cd052782a5bd3943eabdaa`. Audit implementation base before documentation reconciliation was `0b8f61093b48d6237013676f080cbcf0aeffad2b`.

Always re-read current `main` before new implementation work; this checkpoint records the audit boundary, not permission to ignore later commits.

## 4. Product identity

DROPi is a **multimodal logistics platform**, not a drone-only product.

Supported canonical transport concepts include:

- drone;
- auto;
- van;
- e-bike;
- staged/multimodal delivery;
- DronePort / vehicle depot / transfer hub;
- governed fallback.

Channel model:

- C1 — controlled public Marketplace / P2P / self-employed delivery operations;
- C2 — COS contractual controlled operations;
- C3 — EOC critical/emergency operations;
- ADMIN — governance/operations/audit authority.

Missing transport authority must fail closed; UI/server code must not silently convert unknown state into `drone`, `auto` or another mode.

## 5. Canonical roadmap state

### M1 — Application Core Foundation

`IN PROGRESS`

Key state:

- Auth & Accounts — substantial real implementation, still `in-progress` at epic level;
- Private parcel address review (#362) — the candidate lets the owner reuse the recorded pickup and delivery addresses from private history individually or as a pair in the editable parcel form. History is cached per account and a failed or paused read shows a retry. The P2P form starts with a fresh draft after an account switch, and an earlier parcel confirmation or request response cannot alter that draft. The generic creation audit omits request content. Cancellation requires a second, account-bound confirmation. It shows progress, uses the acknowledged status and refreshes history if the outcome is uncertain. The server cancels only a request that still belongs to the owner and is still initiated. The form shows the existing 50,000 gram limit and validates it before sending. Map-pin selection remains open;
  Parcel submission checks required fields, locks the visible draft during one outstanding request and keeps it when acknowledgement is unavailable. The app refreshes account-scoped history, and the server rejects an account mismatch on the submitted draft.
  Android lets the signed-in customer attach a one-time device position to either typed address with foreground permission. Editing, replacing or removing the address discards its draft coordinates. The owner can read the stored positions privately on a compatible build. Marketplace discovery and generic logs exclude them, and account erasure deletes them with the request. Physical-device permission and acceptance and map selection remain open.
  When an endpoint already has a point, the private parcel form asks before starting a replacement capture. Keeping the point, refusing permission or cancelling capture preserves the current draft. Navigation cancels an outstanding capture, and a late position can only update the original account's unchanged endpoint.
  Signed-in account holders can add, edit or remove named addresses in Profile. The private parcel form lets a customer choose and confirm a saved pickup or delivery address, then edit the copied address. The book stays private to the personal session, participates in subject export and erasure, and never rewrites older parcel requests.
  When a draft endpoint already has a point, the saved address chooser explains which action replaces it and which action removes it before the customer applies the address. The other endpoint stays unchanged.
  From the current owner's private history, Android can explicitly copy a recorded address and its saved point into the corresponding parcel draft field. The history asks before replacing entered text or replacing or removing a draft GPS point, including when address text matches. The prompt describes what will happen to the point. Applying one endpoint preserves the other. If both recorded endpoints have valid points, an additional action copies both addresses with their matching points after one explicit confirmation. The address-only action remains available.
  Private parcel history checks the current account again when opening the screen or returning to the foreground. While it checks, older records and their actions are hidden. Cancel and address-replacement prompts clear, while the draft remains editable. A failed read offers a retry.
- Data Persistence & Sync — partial; offline strategy and some persisted preferences/addresses remain open;
- Community Offer pricing (#362) — the form and the server require an explicit currency for each fixed price. The form previews the validated amount with its currency and enables submission only after both are present. The server rejects amounts that do not fit the stored precision. My community offers, moderation and Marketplace show the same stored amount and currency. A missing or unreadable fixed price is shown as unavailable. Account preference, conversion and Android acceptance remain open;
  New fixed-price submissions use the same PHP, EUR, USD and RON choices on Android and the server. Existing offers still display their stored price and currency. Android offers confirmation before reassigning an entered amount to a different currency. A prior client without a currency selector must update to submit a new fixed-price offer.
  The preview, seller history and Marketplace use the device's decimal format for display. The selected currency code and stored amount are preserved. The submission confirmation displays the amount and currency acknowledged by the server for a fixed-price offer.
- Account display currency (#362) — registration lets users choose PHP, EUR, USD or RON or continue without a preference. Profile saves, reloads or clears the preference on the signed-in personal account. A device locale indicating the Philippines suggests PHP without choosing it. This preference leaves original offer prices intact. Android release and physical acceptance are tracked separately;
- Order Management — partial/in-progress;
- B2B delivery mode (#425) — the candidate shows the persisted delivery mode in merchant orders, delivery-partner active missions and mission details. Missing modes display as unavailable. Mission details distinguish an unavailable read from a missing mission and allow a retry. Acceptance and start require a recorded concrete vehicle assignment;
  Mission details also display the recorded B2B delivery status, including when a concrete vehicle is unavailable. An in-progress delivery with a persisted ID links to authenticated, read-only Live Tracking. Both courier feeds and mission details are scoped to the signed-in account. The legacy mission status category remains in the API for installed clients.
  Active Deliveries reports unavailable Marketplace orders and B2B missions separately. Each feed can be retried on its own. The combined count and empty state require successful reads from both feeds. The server reports unavailable database reads as errors for both feeds, including a failure to load Marketplace assignment details.
  Active Deliveries shows the vehicle on Marketplace cards only when the assigned-delivery feed returns both a known vehicle type and a vehicle ID. Owner QA fixtures label this information as a test vehicle. Other cards show when the assignment is unavailable.
  The B2B Active Deliveries card uses the recorded delivery step, matching Mission Details. The list and detail APIs expose the same recorded transport category and leave the concrete vehicle unavailable. The legacy status category remains available to installed clients.
  Expanded B2B Orders show the saved pickup and delivery timestamps when present. The status badge reports the recorded outcome for a cancelled or failed delivery. The last row update keeps its own label.
  STOP and fallback actions describe incident recording. The acknowledgement screen shows that the mission was marked failed after the server saves the incident.
- Marketplace C1 — **reconciled on 2026-09-12 from `completed` back to `in-progress`** because #362/#364 and current source prove remaining canonical gaps;
- Community Offer moderation (#364) — the admin screen and server share approval rules for seller declarations and expiry. If a listing expires while an approval audit is saving, the server rolls back the decision and its audit. The moderator can refresh the pending queue and reject the expired offer. An open photo closes if the listing or image disappears from the current queue or the queue becomes unavailable. Physical Android acceptance is tracked in #364;
  Sellers can select the primary photo in the draft and remove photos before submission. The first photo is the primary one, with the next photo moving into that position after removal. Moderation and saved offer views keep the submitted image order. The existing required photo and moderation checks still apply.
  In **My community offers**, sellers can expand their saved photos in submission order and retry one unavailable image. The primary photo stays in its stored slot. The history continues to require a fresh read for the current owner.
  In moderation, the first saved item photo is labeled **Primary photo** in the queue and the full-size preview. Other photos retain their saved number. If the primary image cannot be loaded, the label stays with its original slot.
  The DROPi-hosted Community Offer photo endpoint serves a rendered WebP preview without embedded device metadata. Existing authorization governs seller, moderator and buyer reads, including earlier DB-hosted photos. This slice changes the response and leaves source records in place.
  New Community Offer submissions prepare photos before the listing transaction and store oriented WebP copies. An unreadable or oversized photo stops the submission with its position in the draft. Generic audit keeps the action and attribution without the original upload. The listing audit records the offer ID, image count and accepted policy version.
  Queue data, previews and an unfinished rejection form are scoped to the current reviewer in Android. The server verifies that the reviewer supplied by current clients matches the authenticated account.
  A rejection reason belongs to the offer selected by that reviewer. Opening another offer's rejection form starts a blank reason. The queue sends one moderation decision at a time. If the decision response cannot be confirmed, the queue hides review actions until a fresh read succeeds. A rejection draft is kept only for an offer that is still pending.
  Submission and moderation validate the same food disclosure fields. Approval stays disabled when saved ingredients, allergens or storage instructions are incomplete, or when prepared food lacks its use-by or consumption date.
  In **My community offers**, the seller sees the saved item condition or an unavailable label for a historical value. They can open the food declarations already recorded for their own offer. The card displays the saved ingredients, allergens, storage and applicable use-by information. Required details that were missing remain visibly unavailable. Buyer acknowledgement and moderation operate separately.
  The buyer's existing approved-offer panel shows the saved description, recognized category and DROPi-hosted photos after a fresh scoped read. The food section keeps its separate declarations and acknowledgement. If the read fails or the offer expires, the panel stops showing the saved content.
- Passenger Mobility (C1 extension) — **PLANNING CANON / NOT LIVE / FAIL-CLOSED**; merged through PR #478, with execution governed by epic #460 and #453–#459; no delivery verification, driving licence or catalog visibility grants passenger authority;
- Cooperative Hub (C1 extension) — **CANONICAL PRODUCT DIRECTION / PLANNING ONLY / NOT IMPLEMENTED**; owner-approved through PR #479, with legal, accounting, PSP, seller-of-record, product-category and organization/RBAC gates still required before implementation;
- COS/C2 — ready/planned; user-facing governed-unavailable scaffolding is not operational completion;
- EOC/C3 — ready/planned; user-facing governed-unavailable scaffolding is not operational completion;
- Admin Operations — partial/in-progress;
- Payments & Wallet — planned/not materially implemented;
- Real-Time & Notifications — partial/in-progress.

### M2 — Audit Core Activation

`COMPLETED` at phase level; maintain regression gates for audit, privacy, attribution and traceability as new domains land.

### M3 — Logic Core / AI-DSS

`FUTURE`, with early partial infrastructure already present (agent identities, queue/state/reporting/orchestrator). Existing runner behavior is not evidence of full operational embedding.

### M4 — Physical Core / DronePort

`FUTURE`. The Logistics Network route shows an unavailable state until #258/#259 provide authoritative station and fleet data. The #468 change removes synthetic operational values and actions from this route. Android release and device acceptance are tracked separately.

### M5 — Operational Core

`FUTURE`, with selected early operational slices already implemented (STOP/FALLBACK, mission state, GPS/WebSocket, proof/evidence). Real fleet/physical network and full execution stack remain incomplete.

### M6 — Public Front

`FUTURE`. Historical website/pitch/reference packages do not constitute current launch readiness.

## 6. Current high-priority open gaps

- #362 — PR #510 adds a future-only local calendar for Community Offer expiry and shows the stored expiry date and time in the current owner's history. Pending and approved offers display Expired once the deadline passes. Owners can refresh moderation status in place. The history distinguishes an empty result from a failed or paused read and offers a retry. The server still validates expiry. The standalone test APK has been delivered. Device acceptance, currency and saved-address/map capture remain open.
  The offer and its photos are rolled back if expiry is reached during the save. The form keeps the draft and refreshes the expiry state so the seller can choose a new date.
  The existing Close offer action reports when closure cannot be confirmed and refreshes owner history. The row changes to closed after the server acknowledges the request.
  The server only closes pending or approved offers belonging to the authenticated owner. If moderation has already rejected the offer, history shows the changed status after refresh. A repeated request for an already closed offer acknowledges the saved state without a second closure audit event.
  The open form and owner history schedule the next clock refresh for the closest visible expiry when it falls before the regular periodic recheck.
  Closing a pending or approved offer from its history card requires a separate confirmation. The owner can keep the offer without sending a change.
  A personal saved address can retain an optional foreground GPS point. The private-parcel chooser can apply the text alone or the text and point to one endpoint. An address edit invalidates its old point. Existing clients and text-only entries remain supported. Reference conversion, map-pin selection, address search and physical acceptance remain open.
  The private-parcel chooser can filter the signed-in account's saved addresses by label or street. The app searches the already loaded address book locally and still requires a separate selection and apply action. External address lookup remains open.
- #364 — the food panel now records a separate, versioned buyer reading receipt tied to the exact seller declarations. The database stores the receipt and required audit together, with duplicate, account, zone, expiry and personal-session checks. Subject export and buyer/seller erasure cover the new snapshots. Governed acquisition and remaining Android/live acceptance are still open; see [the implementation contract](../docs/implementation/COMMUNITY_FOOD_ACKNOWLEDGEMENT.md).
- #425 — remove synthetic transport authority such as unknown state becoming `auto`.
  New B2B position samples report the concrete vehicle as unavailable in Live Tracking and operational evidence. The separately recorded delivery mode remains visible in Delivery stops. Marketplace samples still use the server-authorized recorded vehicle.
  The #515 candidate shows a recorded courier vehicle or an unavailable state in Mission Radar. A fresh, account-scoped assignment read is required before starting Marketplace GPS. The server independently checks the active order and its recorded vehicle when authenticating the broadcaster. A stopped, mismatched or fallback drone leg supplies no current authority. The saved owner QA fixtures retain their designated scope. Stopping, leaving the screen, backgrounding, or changing sessions ends the watch. The display reports queued updates and clears the sample after stopping. The B2B link opens the existing delivery proof form. Authenticated physical acceptance and the wider #425 criteria remain open.
- #396 / #426 — map-first live tracking and authoritative private fixed-point/fallback data contract.
  The Marketplace Live Tracking screen reads the recorded pickup and destination from the active order. The existing assignment rule also supplies a recorded delivery mode when the latest leg matches the assigned courier and in-progress status. The read supplies no asset identifier. A missing, stopped or mismatched assignment shows the mode as unavailable. It loads these stops independently of pilot telemetry. The read is scoped to the current personal C1 session and the recorded customer, merchant or assigned courier. Unrecorded values stay unavailable and a failed read offers a retry. Fixed coordinates, map markers, operational fallback eligibility and physical Android acceptance remain open.
  The same card can read stored B2B pickup and destination text for an in-progress delivery. A direct personal C1 session must belong to the assigned courier or the store owner. The tracking query returns the two addresses and the recorded B2B delivery mode. Live Tracking labels the saved mode as **Recorded transport** and shows an unavailable state if no mode was saved. The card hides its content when out of focus or rechecking. A concrete vehicle assignment, fixed coordinates and fallback eligibility remain open.
  An authorized viewer can refresh the recorded stops from the same card after a successful read, including an unavailable result. The card hides previous stop details while checking. The tracking connection is managed separately.
  The merchant's B2B Orders entry binds the list read to the current personal C1 account. An unavailable read hides the order rows and counts and offers retry. An empty successful read has its own message.
- #468 — Logistics Network unavailable state; standalone build verified, owner device acceptance pending.
- #431 — Active Deliveries rechecks both assigned-work feeds on opening, returning to the foreground and pull-to-refresh. Each feed hides its own prior rows during revalidation; both reads must confirm emptiness before showing the global empty state. Authenticated physical acceptance remains open.
- #258 / #259 — real multimodal fleet registry and availability/assignment/location.
- #461 — controlled future Express 5 migration; Express major is not routine dependency maintenance.
- #475 — repository/public metadata still uses obsolete drone-only / `not a marketplace` identity and must be reconciled to current multimodal canon without rewriting historical archives.
- #476 — the main promotion ruleset is active. Verify applicable checks and record the technical review on the current PR head before merge.
- #165 — source/live test-role infrastructure exists; owner Android/Phantom acceptance remains explicit.
- #460 / #453–#459 — Passenger Mobility Phase 0 legal/entity/jurisdiction-pack decisions remain open; runtime and public exposure stay disabled.

### #425 — Marketplace order transport display

The legacy Marketplace order responses now populate the optional assigned vehicle fields from the same authoritative assignment used by current clients. The optional fallback field is null until a fallback contract exists. The required legacy display mode remains for older Android clients.

The courier sees consistent vehicle labels in Mission Radar and Active Deliveries. Both views require a recorded concrete type and asset ID, and owner QA fixtures read **Test vehicle**. Pending or unavailable assignments remain explicit. Mission Radar requires that same evidence before showing **Broadcast Position**. The oldest Marketplace order screens dereference the legacy mode without a null guard, so legacy order DTO retirement requires a compatible installed-client transition. Physical Android acceptance remains open.

The customer delivery list and customer/merchant order details use the nullable `transportAssignment` in the `myOrders` and `myOrderById` responses. A persisted drone ID supplies an active assignment when the recorded leg matches the order state and its assigned courier. The same courier match is required when both records are completed. Missing, stopped, mismatched and fallback assignments show as unavailable. Active customer orders link to authenticated Live Tracking. Older standalone clients still read the legacy fields during the compatibility window. Partner and B2B vehicle authority, the retirement of legacy fields and owner Android acceptance remain open in #425.

PR #511 also distinguishes unavailable Marketplace order reads from successful empty or missing results in My Deliveries, Order Queue, History and customer/merchant order details. The Android screens offer a retry and hide stale counts and order actions when a read fails. The order endpoints report a database outage as unavailable. This change is on the verified #536 standalone baseline above. Authenticated physical acceptance remains open.

Customer order details in the same candidate show loading, unavailable and retry states independently for Verified History and Operational Evidence. Successful reads can show empty evidence. A failed or paused trace hides the proof and its receipt action until the trace can be read again.

Customer and merchant order details support pull-to-refresh for the recorded status and assignment. The customer screen also refreshes Verified History and Operational Evidence in that gesture. Order detail, history and evidence reads use an account-specific cache key. The server verifies that scope against the authenticated account before reading, and still enforces the existing order access rules.

Order Progress shows the recorded status for cancelled, fallback and completed orders. Verified History shows available events for those orders. The shared execution label is In Delivery across transport modes.

Merchant order details show that in-app issue reporting is unavailable. The previous action displayed a confirmation without creating a report. A merchant reporting workflow requires an authorized channel that records the report and confirms receipt.

## 7. Current truthfulness rules

The #364 disclosure slice uses the existing approved Community Offer read in Marketplace. The food panel displays seller-declared ingredients, allergens, storage and any applicable use-by information. The list and open panel respect the stored expiry while the app is open and on foreground return. A failed Community Offer read has a retry action and is displayed separately from an empty result. A signed-in human customer can explicitly save a reading receipt for the displayed revision; it does not reserve, purchase or certify the offer. Governed acquisition and owner Android verification remain open in #364.

PR #513 rechecks the zone-scoped discovery result when a food panel opens or comes back to the foreground. The panel hides the previous declarations while checking. A paused or failed read can be retried directly in the panel.

The seller's existing Community Offer form lists the requirements still outstanding before submission. It applies the existing food declaration limits, requires use-by information for prepared food and distinguishes a pending currency change. The client checks the same draft when the button is pressed. The server continues to validate the submission and keep it pending until moderation. Full Android acceptance of the seller and moderator roles remains open in #364.

The Community Offer form requires the seller to choose **Item condition**. A new draft or a change of category clears the selection. **Other** remains available as an explicit choice. Moderation receives the existing condition field from the submission.

The form shows the existing occasional Community Offer rules beside the Marketplace posting declarations. Opening or closing the guidance leaves the explicit acknowledgement as the seller's own choice. The guidance follows 04-ZIP Anexa 6B §§3.3–3.3.1 and the C1 positioning resolution.

The approved Community Offer details show the recorded item condition after the current listing is rechecked. Missing or unsupported historical values display as unavailable. The same panel continues to show seller food declarations where applicable.

The seller's **My community offers** history rechecks the signed-in account on return. Cards use readable moderation statuses and show the recorded decision time for approvals and rejections when it is available. While the read runs or fails, prior status and closure actions stay hidden.

The food panel uses a listing-specific filter on the approved, unexpired discovery read. New entries can change the first page without hiding the selected offer. The panel keeps its own expiry and retry state. The selection belongs to the current Marketplace visit, account and zone. Leaving that context clears it.

The food panel confirms that the current listing is still in the food category. Closing the panel via its Close button or Android Back revalidates the Marketplace page. The offer cards wait for the refreshed page, with the established retry state if the read fails.

The Community Offers list also rechecks the current zone on Marketplace focus and when the focused app returns to the foreground. It shows a loading state during refresh so withdrawn offers disappear from the list as soon as the refreshed result arrives.

1. `PROTOTYPE`, `MOCK`, `GOVERNED DATA UNAVAILABLE` and `LIVE` are different states and must never be conflated.
2. UI existence does not equal backend authority.
3. Static station/fleet/alert fixtures must not be presented as live operations.
4. Historical drone-only product wording is historical/reference material, not current product identity.
5. Owner/device acceptance is not inferred from source or CI when an issue explicitly requires it.
6. Repository metadata/public claims must follow current multimodal canon and must not overstate future C2/C3/Payments/Physical capabilities.
7. DROPi Cooperative Hub is an approved product direction, not a currently implemented formation, payment, B2B or export service; its capabilities must remain `PLANNING ONLY / NOT IMPLEMENTED` until the gates in `canonical/DROPI_COOPERATIVE_HUB.md` are satisfied.
8. Passenger Mobility catalog visibility is not operational authority. Company/market/service and partner/person/operator/vehicle gates remain independent, and parcel-delivery authority never unlocks passenger rides.

The #396 telemetry slice distinguishes an authenticated connection from a recent broadcast in Live Tracking and the B2B mission view. A replayed, interrupted or aging sample remains last known, with its timestamp, within the current session. A session switch hides the previous telemetry and closes its socket. Live Tracking uses an explicit order or B2B target, offers a retry when offline, and moves raw coordinates into tracking details. The server continues streaming authenticated positions and leaves arrival estimates and proximity alerts unavailable until #426 supplies a verified destination. Tracking shows the unavailable estimate alongside a live position. The map, recorded mission endpoints and fallback eligibility remain open in #396/#426.

B2B mission supervision reports connection attempts and pilot interruptions alongside the last received sample. It offers Retry tracking when a recorded tracking target is offline and no connection attempt is running.

PR #514 bounds a connection attempt that receives no authentication acknowledgement. After 15 seconds, Live Tracking returns to a retryable state and reports the timeout. The last known position stays labelled within the current session.

The subscriber closes its connection when its route loses focus or the app goes to the background. Returning to the focused route reauthenticates and requires a fresh broadcast before marking a position live.

Live Tracking distinguishes the departure of the last connected broadcaster from a viewer connection failure. The screen keeps any saved observation as last known, clears live ETA and waits for a new broadcast from the same authorized stream.

The tracking server publishes and caches a position only after telemetry persistence. Samples that finish after the sending socket closes or after a newer published position do not return a stream to live.

## 8. Audit status

**MERGED / VERIFIED.**

PR #371 — `AUDIT-001: canonical coverage audit and roadmap reconciliation` — merged on 2026-09-12 at `3eba39af8e3d6e8ab5cd052782a5bd3943eabdaa` with Privacy, operational regression, TypeScript and whitespace validation green.

#286 (`AUDIT-001` Sprint 1–2 QA validation) is completed.

#287 (`VERIFY-001` complete implementation coverage verification) is completed as a **coverage verification task**. Its closure means the roadmap was audited end-to-end and incomplete capabilities are traceable; it does not mean the product itself is fully implemented.

The prior 2026-09-06 audit report is superseded because its base and several defect conclusions became stale and it contained out-of-scope sibling-project material.

`AUDIT_TRACKING.md` remains a June historical snapshot. Its `96.2%` figure must not be used as current canonical product completion.

No replacement product-completion percentage is canonical yet; use phase/capability status until the owner approves a weighting method.

## 9. Repository governance state

- GitHub activated [ruleset #28746677](https://github.com/caliofmarian-ai/dropi-mobile/rules/28746677) on 2026-12-04. It requires a pull request with a current base and the GitHub Actions check `Run DROPi test suites` (app ID `15368`), blocks deletion and force pushes, and has no bypass actors. The single-maintainer workflow requires a technical review recorded on the PR head. Its configured external approval count is zero. [Deployment](../DEPLOYMENT.md#5-protecția-promovării-în-main-476) covers review evidence, rule verification and recovery.
- The repository description still reflects obsolete drone-only / `not a marketplace` wording; #475 owns current public repository identity.
- Historical recovered packages may retain their original wording for provenance; they are not current product truth.
- Issue/PR status must not substitute for source evidence when the two have drifted; reconcile explicitly (as done for Marketplace #71).

## 10. Dependency maintenance state

A broad dependency cleanup was completed before the canonical audit, including compatible Expo SDK 54 patch maintenance and several server/tooling/security-compatible updates.

Npm Dependabot version-update PR generation is **temporarily frozen after the audit boundary** to preserve a stable execution/reorganization window. This does not change the security-update responsibility. Re-enable routine version updates in a controlled maintenance window with grouping and major-migration guards after the first post-audit priority wave is established.

## 11. Next execution order

Audit/reorganization is complete. Execute from fresh current-main branches in this order:

1. finish Priority-A M1 truthfulness/product gaps (#362, #364, #425, #396/#426, #468);
2. fix repository governance/identity drift (#475, #476) in parallel where it does not block product work;
3. reconcile/complete remaining M1 Order/Admin/Realtime batches;
4. implement C2/C3 and Payments with real backend authority, not UI-only scaffolding;
5. progress M3 eligibility/routing and AI operational embedding;
6. progress M4/M5 real fleet/DronePort/physical/operational stack;
7. rebuild/promote current Public Front only from evidence-backed capabilities.

DROPi Cooperative Hub may now be decomposed into research, validation and planning issues. It does not enter implementation execution until its remaining professional, commercial, payment, category and architecture gates are satisfied and the Product Owner schedules the implementation slice.

Passenger Mobility executes only through epic #460 and its phased backlog. Begin with Phase 0 legal/entity/jurisdiction work in #453 and, only for a tricycle target, #454. Do not begin operational ride implementation or public exposure until the selected scope has approved source traceability and its required legal, insurance, privacy, payment, safety and operating gates.

## 12. Session close rule

At the end of substantial future work:

- update this checkpoint when the high-level current state changes;
- preserve historical evidence in Git/issues/audit reports;
- do not reintroduce a stale-session branch/SHA as current authority;
- never mix sibling projects into DROPi Mobile status.
