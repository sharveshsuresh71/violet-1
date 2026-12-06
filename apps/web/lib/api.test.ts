import { describe, expect, it } from "vitest";
import { errorMessage } from "./api";

describe("errorMessage", () => {
  it("reads string detail", () => expect(errorMessage({ detail: "Nope" }, 400)).toBe("Nope"));
  it("joins validation errors", () => expect(errorMessage({ detail: [{ msg: "a" }, { msg: "b" }] }, 422)).toBe("a; b"));
  it("falls back to status", () => expect(errorMessage(null, 500)).toBe("Request failed (500)"));
});

import { errorMessage as errMsg } from "./api";
import { describe as d2, expect as e2, it as i2 } from "vitest";

d2("proxy and gateway errors", () => {
  i2("explains a 502 from the proxy instead of a bare status", () => {
    const m = errMsg(null, 502);
    e2(m).toContain("502");
    e2(m).toContain("API_URL");
  });
  i2("keeps server detail messages untouched", () => {
    e2(errMsg({ detail: "Invalid email or password" }, 401)).toBe("Invalid email or password");
  });
  i2("tells people when they are rate limited", () => {
    e2(errMsg(null, 429)).toContain("Too many attempts");
  });
});
