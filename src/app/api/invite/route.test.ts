import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  findOrCreateOAuthUser: vi.fn(),
  setSession: vi.fn(),
  clearSession: vi.fn(),
}));

vi.mock("@/infrastructure/auth", () => auth);

const login = vi.hoisted(() => ({ sendLoginCode: vi.fn(), consumeCode: vi.fn() }));
vi.mock("@/infrastructure/login", () => login);
vi.mock("@/infrastructure/db", () => ({ now: vi.fn(), run: vi.fn() }));

import { POST } from "./route";

describe("email sign-in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.findOrCreateOAuthUser.mockReturnValue("user-1");
  });

  it("requests mailbox verification without starting a session", async () => {
    login.sendLoginCode.mockResolvedValue(Response.json({ ok: true }));
    const response = await POST(new Request("http://localhost/api/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "User.Name@Gmail.com", consent: true }),
    }));

    expect(response.status).toBe(200);
    expect(login.sendLoginCode).toHaveBeenCalledWith("user.name@gmail.com", expect.any(Request));
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it("still rejects an invalid email address", async () => {
    const response = await POST(new Request("http://localhost/api/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", consent: true }),
    }));

    expect(response.status).toBe(400);
    expect(auth.findOrCreateOAuthUser).not.toHaveBeenCalled();
  });
});
