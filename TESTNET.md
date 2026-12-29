# Testnet evidence

## P2P.me route: USDC from Stellar testnet to Base Sepolia, 2026-12-28

Sent from the web app (branch `p2pme`) with Circle's CCTP and Forwarding Service. 3.00 USDC burned on Stellar, fee 0.052674 USDC, 2.947326 USDC minted to `0xB6E987…15A82e` on Base Sepolia. Selling on P2P.me was not tested.

| Step | Transaction |
|---|---|
| `deposit_for_burn_with_hook` on Stellar testnet | [`24b49a82…`](https://stellar.expert/explorer/testnet/tx/24b49a8264abecd6779c5302fc0bd620079e7eeb9d40583bf4db500a29d2a1d6) |
| Mint on Base Sepolia, submitted by Circle | [`0x9a93739c…`](https://sepolia.basescan.org/tx/0x9a93739cf433f91d78f5af34e2b12b2c7978634960500380ce55448dc9d6e622) |

## Current deployment: full flow in the web app, 2026-12-28

These are the contracts in `web/src/deployment.json`. The organizer signed with a wallet; the bodega and the winner used passkey smart accounts, with the relayer paying their fees.

| Contract | Id |
|---|---|
| Prize | [`CBBABKEEQ2BIYQHLA5DBRJSIDLBZJ6YBMKKS6HWWRDBUJGM4CKMMS4NB`](https://stellar.expert/explorer/testnet/contract/CBBABKEEQ2BIYQHLA5DBRJSIDLBZJ6YBMKKS6HWWRDBUJGM4CKMMS4NB) |
| Credential (ZK verifier) | [`CCQSTSXMETSGUUWZRKI6H47DEYEEYTC4OYIO652UFSE5PMH2IAMSG76L`](https://stellar.expert/explorer/testnet/contract/CCQSTSXMETSGUUWZRKI6H47DEYEEYTC4OYIO652UFSE5PMH2IAMSG76L) |
| Market | [`CA3XGL7L5FRRJNF2UQBMIIZC5OSS3OSGMGSXQBQLCROKQLG767P5IMG2`](https://stellar.expert/explorer/testnet/contract/CA3XGL7L5FRRJNF2UQBMIIZC5OSS3OSGMGSXQBQLCROKQLG767P5IMG2) |
| Resolver | [`CBHKS45VPEDE2QEPLRZJ635N25RJRGXWVHMJIO22L5XCJDYBIXEC5CJR`](https://stellar.expert/explorer/testnet/contract/CBHKS45VPEDE2QEPLRZJ635N25RJRGXWVHMJIO22L5XCJDYBIXEC5CJR) |
| Trustless Work escrow of the sale | [`CDGTOJOVFCBT6BTG2IWMIHMPJAIMECIBDQL5VFIMRXGNNWCKDEUIUDPY`](https://stellar.expert/explorer/testnet/contract/CDGTOJOVFCBT6BTG2IWMIHMPJAIMECIBDQL5VFIMRXGNNWCKDEUIUDPY) |

| Step | Transaction |
|---|---|
| Organizer activates the event from the app with the one-time link | [`a3cbe0d4…`](https://stellar.expert/explorer/testnet/tx/a3cbe0d43ce4527951ef3605c5a5ef4d77859aaf0153c134607debe5661701d6) |
| Bodega's passkey smart account is created | [`482137a7…`](https://stellar.expert/explorer/testnet/tx/482137a7e0a54edd9525f27dced370d9e970a7d9a675fb37f05b65276de20d7f) |
| Bodega joins the circle | [`e7163405…`](https://stellar.expert/explorer/testnet/tx/e7163405483e76ee7f7b5c41d668a35240e830d22db0faee5c33c48c2c4ad164) |
| Organizer sponsors the bodega's stake | [`ad1f74eb…`](https://stellar.expert/explorer/testnet/tx/ad1f74eb99f9188a30079d7fa3014fd667ee55c371de6b3373aae83e4f4ec5d6) |
| Organizer approves the bodega | [`6ef8234c…`](https://stellar.expert/explorer/testnet/tx/6ef8234c648437b75e8999ad6eb2fad99b463268ace11129425a76bbd3f74954) |
| Organizer funds the prizes | [`67fe3f15…`](https://stellar.expert/explorer/testnet/tx/67fe3f151ebda94bd410207517ae08493af41380006486ea24f8924153cff101) |
| Winner's passkey smart account is created | [`82b05776…`](https://stellar.expert/explorer/testnet/tx/82b05776489dfe8f7912dec3f665ee6f8a136ee9612398f1c6efd6200c6ae74c) |
| Winner claims the prize | [`2563a773…`](https://stellar.expert/explorer/testnet/tx/2563a773a06f7ea27962be353e5574da7b805a6320cfc32cb0c2db53b3d02dd5) |
| Winner sells 2 USDC | [`7b8953c3…`](https://stellar.expert/explorer/testnet/tx/7b8953c396a3ac435785458feebc3f7c2aa2db7c21641f9ff8bc1aa2dd3f6476) |
| Bodega accepts: a Trustless Work escrow is deployed and funded | [`150d1d05…`](https://stellar.expert/explorer/testnet/tx/150d1d0542a3c2b098e2f06ade3b3998431cdceba158064afaf45e64b0e9b02f) |
| Bodega marks the soles as paid | [`65fda2d2…`](https://stellar.expert/explorer/testnet/tx/65fda2d244525b065e009c3361fa2540ff821626e3baa5fe46d048470dd1ac3a) |
| Winner confirms; the escrow pays the bodega | [`b135c6bf…`](https://stellar.expert/explorer/testnet/tx/b135c6bfacd897f5fbfd8bdb60edc193de19a7d9ea380a1b9b57e26fad452926) |
| Organizer publishes the list of registered people | [`f2943e1b…`](https://stellar.expert/explorer/testnet/tx/f2943e1bb421e267a3e1483a6d1612c5be28478b045fda8ddcd56310b3fe3c1f) |
| Winner verifies in zero knowledge (Groth16 proof made in the browser, checked on-chain) | [`7e7937c2…`](https://stellar.expert/explorer/testnet/tx/7e7937c20881fa9833913493d65e5dba4d3e4b5799c068ab04dba38ef355f4b1) |

## Earlier deployment: full flow with ZK verification, 2026-12-27

Organizer, bodega and winner each signed with a passkey smart account; the relayer paid every fee.

| Contract | Id |
|---|---|
| Prize | [`CDSUR47EVZDI4KTIN3IDTFUWRC7WBSQFFXMYXATSOA34F3Q2X45EOC3A`](https://stellar.expert/explorer/testnet/contract/CDSUR47EVZDI4KTIN3IDTFUWRC7WBSQFFXMYXATSOA34F3Q2X45EOC3A) |
| Credential (ZK verifier) | [`CBCRXLKDCV6JRTUPC3CNZAVFTYMU25SPLIX763S23UIMUADOKDRYD6K6`](https://stellar.expert/explorer/testnet/contract/CBCRXLKDCV6JRTUPC3CNZAVFTYMU25SPLIX763S23UIMUADOKDRYD6K6) |
| Market | [`CA7SALTMQWZ5SQWG7I33AGGGKTJJMM7GJ4FATDCAX7CZJ43IKGG72ULG`](https://stellar.expert/explorer/testnet/contract/CA7SALTMQWZ5SQWG7I33AGGGKTJJMM7GJ4FATDCAX7CZJ43IKGG72ULG) |
| Resolver | [`CARJ76V54ZT3BMJDBPGBFYFVDEYLFEAMQWSJJIGNWUWI5JHB6RTUUKFB`](https://stellar.expert/explorer/testnet/contract/CARJ76V54ZT3BMJDBPGBFYFVDEYLFEAMQWSJJIGNWUWI5JHB6RTUUKFB) |

| Step | Transaction |
|---|---|
| Bodega joins the circle (passkey account) | [`ae7bfc57…`](https://stellar.expert/explorer/testnet/tx/ae7bfc57085402af09dcb90ef25b611d861828c424cd0fe557c0cc2c19cdca11) |
| Organizer sponsors the bodega's stake | [`fe8c5b12…`](https://stellar.expert/explorer/testnet/tx/fe8c5b121776b538782cb589bfe0ee4ab665864589f7732ff0e52e96b68830aa) |
| Organizer approves the bodega | [`e9bece6f…`](https://stellar.expert/explorer/testnet/tx/e9bece6fb687a94508dfbbd108469661aeadc89ef67b4ce8d9ff39a380181926) |
| Organizer funds a prize | [`601cf2f9…`](https://stellar.expert/explorer/testnet/tx/601cf2f9e1fe4846460d241ed24c0bc562d9effd919e4ecadaa343669f771af8) |
| Winner's passkey smart account is created | [`c27bbe35…`](https://stellar.expert/explorer/testnet/tx/c27bbe3530bbbfe7c470759280850156acbd8ac8a42d00111ddb42d9feca3cde) |
| Winner claims the prize | [`ed5a2952…`](https://stellar.expert/explorer/testnet/tx/ed5a29526fa8e153f23529c7d615fa0347dd4faf6823f6ad04803f157de5f6fa) |
| Organizer publishes the list of registered people | [`d4c2c2b4…`](https://stellar.expert/explorer/testnet/tx/d4c2c2b4a9e93ccb34b65212f3aef7dee5d4524f8ade9a56469d6e74c918913b) |
| Winner verifies in zero knowledge (proof made in the browser) | [`1893640c…`](https://stellar.expert/explorer/testnet/tx/1893640cf05c3b201a0a51c4a11a9001f2a62d93bd9fcbe9bc6cb194da002db6) |
| Winner sells 2 USDC | [`9a83433c…`](https://stellar.expert/explorer/testnet/tx/9a83433c9df3306f39f8d994fa4502f10ca0f4595af3ae47681678b773f96689) |
| Bodega accepts: a Trustless Work escrow is deployed and funded | [`dfb2ae29…`](https://stellar.expert/explorer/testnet/tx/dfb2ae294b0751e3bf1bef2066aa5e2cadbee5e1893d97353dc777ac1c3b3531) |
| Bodega marks the soles as paid | [`63b237eb…`](https://stellar.expert/explorer/testnet/tx/63b237eb14f69c9bc5c3a8f5e05a0d140b03a18abe36e14bb43ca0bb93877d2e) |
| Winner confirms; the escrow pays the bodega | [`308d8ffb…`](https://stellar.expert/explorer/testnet/tx/308d8ffb1ea94608a0bc041a357ca75839e12acdb298b662c79df27cbed755f2) |

## Scripted run (sale and refund), 2026-12-26

An earlier version of the contracts, driven from the command line. It also covers the refund path.

Run of `zk/testnet-sale.mjs` on Stellar testnet, 2026-12-26.

| Contract | Id |
|---|---|
| Credential (ZK verifier) | [`CB5W2MQ22VML4LISK5NIR35HAEBBS6CZDGIZIYEG7QVHYI5X6JQYB3NP`](https://stellar.expert/explorer/testnet/contract/CB5W2MQ22VML4LISK5NIR35HAEBBS6CZDGIZIYEG7QVHYI5X6JQYB3NP) |
| Market | [`CBO5EUZA3K6UCWUUAIEK2L7D3FW5XD6L7U25AHJAUVJQEFQ3XH7KRXKQ`](https://stellar.expert/explorer/testnet/contract/CBO5EUZA3K6UCWUUAIEK2L7D3FW5XD6L7U25AHJAUVJQEFQ3XH7KRXKQ) |
| Resolver | [`CDQFCLPSFMB3ZELPN2UAUH7BF35M6ERI7OVH4VZKC5KQWU6V7VSCVEFE`](https://stellar.expert/explorer/testnet/contract/CDQFCLPSFMB3ZELPN2UAUH7BF35M6ERI7OVH4VZKC5KQWU6V7VSCVEFE) |
| Trustless Work escrow, sale 1 | [`CBGVGBBXWL22ISV55WE2HORSTQQ4U6BRLTTY676OYVEEN3KPSGT3K3GC`](https://stellar.expert/explorer/testnet/contract/CBGVGBBXWL22ISV55WE2HORSTQQ4U6BRLTTY676OYVEEN3KPSGT3K3GC) |
| Trustless Work escrow, sale 2 | [`CAKV2NQLFNV6KRXWMOIBOANOD4YT2XIABCRDCKWEW6CTMMR4Z55R33IS`](https://stellar.expert/explorer/testnet/contract/CAKV2NQLFNV6KRXWMOIBOANOD4YT2XIABCRDCKWEW6CTMMR4Z55R33IS) |

| Step | Transaction |
|---|---|
| Organizer publishes the root of registered people | [`531c387e…`](https://stellar.expert/explorer/testnet/tx/531c387e8583bade57e3628c72d7452bd10e1996ee3e01b9b8963468a170bf20) |
| Winner proves in zero knowledge; Groth16 verified on-chain | [`a9111d3c…`](https://stellar.expert/explorer/testnet/tx/a9111d3c31de1ec3a2e08f6580106082a5d4c39f6f0685b002ebb91a594dc0fe) |
| Bodega joins the circle with a 5 USDC stake | [`5da0a05f…`](https://stellar.expert/explorer/testnet/tx/5da0a05f155931224b4c3e6b4b91a9ae7a918b2200bc10c7809f53864660a330) |
| Sale 1: winner sells 2 USDC | [`9d26cbe5…`](https://stellar.expert/explorer/testnet/tx/9d26cbe52386a72cbd193c528dab953328cfef72ec9c2630c22a3dbafce23ee1) |
| Sale 1: bodega accepts, a Trustless Work escrow is deployed and funded | [`738ada53…`](https://stellar.expert/explorer/testnet/tx/738ada53b1fc41393dd41748d4677c1621ce70a2374e1372a7c49a375f30b21e) |
| Sale 1: bodega marks the soles as paid | [`f4e5775f…`](https://stellar.expert/explorer/testnet/tx/f4e5775f4a30615c35520924fdfb30c63043d85d643132c6be85ff8fa28b5d49) |
| Sale 1: winner confirms, escrow released | [`21f9f7b4…`](https://stellar.expert/explorer/testnet/tx/21f9f7b46ed6fbe41796f230a5bd4bffe70f0003a192576f4eec69784b649424) |
| Sale 2: winner sells 2 USDC | [`44eff1ee…`](https://stellar.expert/explorer/testnet/tx/44eff1eef8ac2a58ec030237588cfd57d454d3ddabc1333f97127efda32fe7dd) |
| Sale 2: bodega accepts | [`cf9db5ba…`](https://stellar.expert/explorer/testnet/tx/cf9db5ba15da49b70ecd5e905c901cb9ee31c409be3846d6d0df86f8aa0eeef7) |
| Sale 2: bodega gives up, winner refunded through the resolver | [`c85236e4…`](https://stellar.expert/explorer/testnet/tx/c85236e42e96576b4da627063c0a86a0cd74ed830f07c08225bd441d5441ac91) |

Result: sale 1 `Completed`, sale 2 `Refunded`. On the refund the winner got 2.02 USDC back:
the bodega's stake covered the 0.3% Trustless Work fee and the 1% penalty.
