# Testnet evidence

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
