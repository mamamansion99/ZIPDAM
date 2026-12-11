import assert from "node:assert/strict";
import handler from "../api/admin.js";

let forwardedPayload;
global.fetch = async (_url, options) => {
  forwardedPayload = JSON.parse(options.body);
  return new Response(
    JSON.stringify({
      ok: true,
      orderId: "ODTEST",
      orderMode: "ADMIN",
    }),
    {
      status: 200,
      headers: { "content-type": "application/json" },
    },
  );
};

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
    json(value) {
      this.body = value;
      return this;
    },
  };
}

const response = createResponse();
await handler(
  {
    method: "POST",
    body: {
      action: "admin_order",
      idToken: "token",
      lineUserId: `U${"a".repeat(32)}`,
      selectedCustomerId: `U${"b".repeat(32)}`,
      store: "Store",
      cart: [
        {
          id: "SKU-1",
          brand: "Browser brand",
          name: "Browser name",
          size: "Browser size",
          qty: 2,
          price: 1,
        },
      ],
    },
  },
  response,
);

assert.equal(response.statusCode, 200);
assert.equal(response.body.ok, true);
assert.equal(forwardedPayload.action, "admin_order");
assert.equal(forwardedPayload.cart[0].SKU, "SKU-1");
assert.equal(forwardedPayload.cart[0].qty, 2);
assert.equal("price" in forwardedPayload.cart[0], false);

const createResponseResult = createResponse();
await handler(
  {
    method: "POST",
    body: {
      action: "admin_customer_create",
      idToken: "token",
      lineUserId: `U${"a".repeat(32)}`,
      displayName: "Admin name",
      customerDisplayName: "New customer",
      store: "New store",
      area: "New area",
      phone: "0812345678",
      address: "New address",
      ignoredPrivateField: "must not be forwarded",
    },
  },
  createResponseResult,
);
assert.equal(createResponseResult.statusCode, 200);
assert.equal(forwardedPayload.action, "admin_customer_create");
assert.equal(forwardedPayload.displayName, "Admin name");
assert.equal(forwardedPayload.customerDisplayName, "New customer");
assert.equal(forwardedPayload.store, "New store");
assert.equal("ignoredPrivateField" in forwardedPayload, false);

const pricedResponse = createResponse();
await handler(
  {
    method: "POST",
    body: {
      action: "admin_order",
      idToken: "token",
      lineUserId: `U${"a".repeat(32)}`,
      selectedCustomerId: "MANUAL-0009",
      cart: [{ id: "SKU-1", qty: 12, unitPrice: "85" }],
    },
  },
  pricedResponse,
);
assert.equal(forwardedPayload.cart[0].unitPrice, 85);

const pricesResponse = createResponse();
await handler(
  {
    method: "POST",
    body: {
      action: "admin_store_prices",
      idToken: "token",
      lineUserId: `U${"a".repeat(32)}`,
      selectedCustomerId: "MANUAL-0009",
      store: "Purple Drug",
      extra: "dropped",
    },
  },
  pricesResponse,
);
assert.equal(pricesResponse.statusCode, 200);
assert.equal(forwardedPayload.action, "admin_store_prices");
assert.equal(forwardedPayload.selectedCustomerId, "MANUAL-0009");
assert.equal(forwardedPayload.store, "Purple Drug");
assert.equal("extra" in forwardedPayload, false);

const invalidResponse = createResponse();
await handler(
  {
    method: "POST",
    body: { action: "not_admin_action" },
  },
  invalidResponse,
);
assert.equal(invalidResponse.statusCode, 400);

console.log("admin API tests passed");
