import { whoIsAsking } from "../route";

/**
 * WHO IS ASKING (barracuda #1128). WHAT TURNS THIS RED: a signed-in customer keyed by anything but the customer's id; a guest with no key at all; a guest's
 * forwarded visitor key being used without a shape check (a header injected as a Redis key); the source being taken from anything but `x-real-ip`.
 */
describe("whoIsAsking", () => {
  it("a signed-in customer is keyed by the id, with the address as the source", () => {
    expect(
      whoIsAsking({ auth_context: { actor_id: "cus_1" }, headers: { "x-real-ip": "198.51.100.1" } })
    ).toEqual({ caller: "customer:cus_1", source: "ip:198.51.100.1" });
  });

  it("a guest is keyed by the forwarded visitor key when it is well formed, else by the address", () => {
    const visitor = "a".repeat(32);
    expect(whoIsAsking({ headers: { "x-real-ip": "198.51.100.1", "x-acropora-visitor": visitor } })).toEqual({
      caller: `visitor:${visitor}`,
      source: "ip:198.51.100.1",
    });
    for (const bad of ["short", "G".repeat(32), "a".repeat(100), "../../x", ""])
      expect(whoIsAsking({ headers: { "x-real-ip": "198.51.100.1", "x-acropora-visitor": bad } })).toEqual({
        caller: "ip:198.51.100.1",
        source: "ip:198.51.100.1",
      });
  });

  it("two guests behind two addresses get two keys; with no address and no visitor key there is no key", () => {
    const a = whoIsAsking({ headers: { "x-real-ip": "198.51.100.1" } });
    const b = whoIsAsking({ headers: { "x-real-ip": "198.51.100.2" } });
    expect(a.caller).not.toBe(b.caller);
    expect(whoIsAsking({ headers: {} })).toEqual({ caller: null, source: null });
    expect(whoIsAsking({})).toEqual({ caller: null, source: null });
  });
});
