import assert from "node:assert/strict";
import handler from "../api/catalog.js";

let gasPayload;
global.fetch = async () =>
  new Response(JSON.stringify(gasPayload), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const product = (SKU, Name) => ({
  SKU, Brand: "Onetouch", Size: "Big", Name, mm: 52, pack: 12, price: 70, promo_price: null, image_key: "",
});

// Best-seller SKUs from Apps Script become a 1-based rank on matching products.
gasPayload = {
  ok: true,
  catalog: [product("ONE-0028", "Onetouch 003"), { ...product("ONE-0029", "Onetouch แฮปปี้"), soldOut: true }],
  bestSellers: ["ONE-0029", "GONE-0001"],
};
let res = createResponse();
await handler({ method: "GET" }, res);
assert.equal(res.statusCode, 200);
assert.equal(res.body.products[0].bestSellerRank, undefined);
assert.equal(res.body.products[1].bestSellerRank, 1);
assert.deepEqual(res.body.products.map(p => p.soldOut), [false, true]);

// An older backend without bestSellers still serves the catalog unchanged.
delete gasPayload.bestSellers;
res = createResponse();
await handler({ method: "GET" }, res);
assert.equal(res.statusCode, 200);
assert.equal(res.body.products.length, 2);
assert.ok(res.body.products.every(p => p.bestSellerRank === undefined));

console.log("catalog api tests passed");
