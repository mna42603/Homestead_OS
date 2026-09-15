import { expect } from "vitest";
import { confirmAccountPassword, createAccount, deactivateAccount, login, localApiRequest, type AccountRole } from "./userAccounts";

export async function exerciseInstalledAccountSecurity(password: string) {
  const roles: AccountRole[] = ["parent", "child", "employee", "volunteer", "owner"];
  for (const role of roles) {
    await login("acceptance_owner", password);
    await confirmAccountPassword(password);
    const username = `acceptance_${role}_secondary`;
    const user = await createAccount({ username, display_name: `Synthetic ${role}`, role, password });
    expect(user.role).toBe(role);
    await login(username, password);
    const oldToken = sessionStorage.getItem("hearthland.auth.token.v1")!;
    if (["child", "employee", "volunteer"].includes(role)) await expect(localApiRequest("/api/users")).rejects.toMatchObject({ status: 403 });
    if (role === "owner") {
      const changed = password + "-changed";
      await localApiRequest("/api/auth/password", { method: "POST", body: JSON.stringify({ current_password: password, new_password: changed }) });
      await login(username, changed);
      const recoveryToken = sessionStorage.getItem("hearthland.auth.token.v1")!;
      await login("acceptance_owner", password);
      await confirmAccountPassword(password);
      await localApiRequest(`/api/auth/users/${user.id}/recover`, { method: "POST", body: JSON.stringify({ new_password: password }) });
      await expect(localApiRequest("/api/auth/me", { headers: { Authorization: `Bearer ${recoveryToken}` } })).rejects.toMatchObject({ status: 401 });
      await login(username, password);
    }
    await login("acceptance_owner", password);
    await confirmAccountPassword(password);
    await deactivateAccount(user.id);
    await expect(localApiRequest("/api/auth/me", { headers: { Authorization: `Bearer ${oldToken}` } })).rejects.toMatchObject({ status: 401 });
  }
  const owner = await login("acceptance_owner", password);
  await confirmAccountPassword(password);
  await expect(deactivateAccount(owner.id)).rejects.toMatchObject({ status: 400 });
}
