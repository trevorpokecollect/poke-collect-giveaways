import { describe, expect, it, vi } from "vitest";

vi.mock("../app/shopify.server", () => ({ unauthenticated: {} }));

import { prizeOrderCustomer } from "../app/lib/prize-order.server";

// Shopify (Feb 1, 2027): without write_customers, an order may link an existing customer but
// not change them. Prize orders must never send customer details for an existing customer.
describe("prize order customer", () => {
  it("links an existing customer by id only", () => {
    expect(
      prizeOrderCustomer("a@b.c", "Ash Ketchum", "gid://shopify/Customer/1"),
    ).toEqual({ toAssociate: { id: "gid://shopify/Customer/1" } });
  });

  it("creates a new customer with just email and name", () => {
    expect(prizeOrderCustomer("a@b.c", "Ash Ketchum", null)).toEqual({
      toUpsert: { email: "a@b.c", firstName: "Ash", lastName: "Ketchum" },
    });
  });
});
