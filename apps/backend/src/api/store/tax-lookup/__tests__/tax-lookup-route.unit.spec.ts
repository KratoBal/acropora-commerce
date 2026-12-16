import { GET } from "../route";

const ask = jest.fn();
jest.mock("../../../../workflows/utils/tax-lookup/os-tax-lookup", () => ({
  ...jest.requireActual("../../../../workflows/utils/tax-lookup/os-tax-lookup"),
  askOsForTaxpayer: (...args: unknown[]) => ask(...args),
}));

const FOUND = { status: "found", name: "Minta Kft.", address: null };
const call = async (taxNumber: string | undefined, actorId?: string) => {
  const res = { json: jest.fn() };
  const req = {
    validatedQuery: { tax_number: taxNumber },
    auth_context: actorId ? { actor_id: actorId } : undefined,
  };
  await GET(req as never, res as never);
  return res;
};

/**
 * GET /store/tax-lookup. WHAT TURNS THIS RED: a malformed number answered with a 200 or asked of the OS; the OS's answer not reaching the buyer; the OS being asked
 * with anything but the bare core.
 */
describe("GET /store/tax-lookup", () => {
  beforeEach(() => ask.mockReset());

  it("answers a well-formed number with the OS's answer", async () => {
    ask.mockResolvedValue(FOUND);
    const res = await call("10773381-2-44");
    expect(res.json).toHaveBeenCalledWith(FOUND);
    expect(ask.mock.calls[0]![0]).toBe("10773381");
  });

  it("refuses a malformed number with an error and asks the OS nothing", async () => {
    await expect(call("10773382")).rejects.toMatchObject({
      type: "invalid_data",
    });
    await expect(call(undefined)).rejects.toMatchObject({
      type: "invalid_data",
    });
    expect(ask).not.toHaveBeenCalled();
  });
});
