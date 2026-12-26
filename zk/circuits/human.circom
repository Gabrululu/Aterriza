pragma circom 2.1.6;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/mux1.circom";

// "I am one of the people the issuer registered, and I have not used this
// identity before", without saying which one.
//
//   commitment = Poseidon(secret)            leaf the issuer adds to the tree
//   nullifier  = Poseidon(secret, scope)     same person, same contract, same value
//
// `account` binds the proof to one Stellar account, so a proof seen on the
// network cannot be replayed by someone else.
template Human(depth) {
    signal input secret;
    signal input index;
    signal input siblings[depth];

    signal input scope;
    signal input account;

    signal output root;
    signal output nullifier;

    component leaf = Poseidon(1);
    leaf.inputs[0] <== secret;

    component bits = Num2Bits(depth);
    bits.in <== index;

    signal node[depth + 1];
    node[0] <== leaf.out;

    component order[depth];
    component hash[depth];
    for (var i = 0; i < depth; i++) {
        // bit 0: (node, sibling); bit 1: (sibling, node)
        order[i] = MultiMux1(2);
        order[i].c[0][0] <== node[i];
        order[i].c[0][1] <== siblings[i];
        order[i].c[1][0] <== siblings[i];
        order[i].c[1][1] <== node[i];
        order[i].s <== bits.out[i];

        hash[i] = Poseidon(2);
        hash[i].inputs[0] <== order[i].out[0];
        hash[i].inputs[1] <== order[i].out[1];
        node[i + 1] <== hash[i].out;
    }
    root <== node[depth];

    component nh = Poseidon(2);
    nh.inputs[0] <== secret;
    nh.inputs[1] <== scope;
    nullifier <== nh.out;

    // Keep the compiler from dropping the public input.
    signal accountSquared;
    accountSquared <== account * account;
}

component main {public [scope, account]} = Human(16);
